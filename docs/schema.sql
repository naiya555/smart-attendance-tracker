-- =============================================================================
-- Smart Attendance — database design reference
-- Target: Supabase Postgres 15+
--
-- This file is the design record only. The runnable version lives in
-- supabase/migrations/0001_foundation.sql, 0002_academics.sql and
-- 0003_calendar_reviews_storage.sql, which were applied and verified against
-- PostgreSQL 17 with supabase/tests/local/run.sh.
-- Differences from this draft:
--   * slot_range uses an immutable expression (see the timetables section).
--   * the audit trigger writes clock_timestamp(), so same-transaction edits
--     keep their order.
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- -----------------------------------------------------------------------------
-- Shared helpers
-- -----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 1. profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  roll_number text,
  college_name text not null default '',
  department text not null default '',
  division text not null default '',
  current_semester_id uuid,
  target_percentage numeric(5,2) not null default 80.00
    check (target_percentage > 0 and target_percentage <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();

-- New auth user -> empty profile (no fake data)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'), ''), ''))
  on conflict (id) do nothing;
  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 2. semesters
-- -----------------------------------------------------------------------------
create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  academic_year text not null,
  start_date date not null,
  end_date date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_semester_dates check (end_date >= start_date)
);

create trigger trg_semesters_touch before update on public.semesters
for each row execute function public.touch_updated_at();

alter table public.profiles
  add constraint fk_profiles_active_semester
  foreign key (current_semester_id) references public.semesters(id) on delete set null;

-- a profile may only point at its own semester
create or replace function public.check_profile_semester_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.current_semester_id is not null
     and not exists (select 1 from public.semesters s
                     where s.id = new.current_semester_id and s.user_id = new.id) then
    raise exception 'semester % does not belong to this profile', new.current_semester_id;
  end if;
  return new;
end $$;

create trigger trg_profiles_semester_owner
before insert or update of current_semester_id on public.profiles
for each row execute function public.check_profile_semester_owner();

-- -----------------------------------------------------------------------------
-- 3. user_settings (thresholds, reminders) — required by the Settings screen
-- -----------------------------------------------------------------------------
create table public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  target_percentage numeric(5,2) not null default 80.00
    check (target_percentage > 0 and target_percentage <= 100),
  warning_threshold numeric(5,2) not null default 75.00
    check (warning_threshold > 0 and warning_threshold <= 100),
  safe_margin numeric(5,2) not null default 5.00 check (safe_margin >= 0 and safe_margin <= 100),
  review_reminder_days smallint not null default 2 check (review_reminder_days between 0 and 14),
  unmarked_reminder_hour smallint not null default 18 check (unmarked_reminder_hour between 0 and 23),
  holiday_reminder_days smallint not null default 3 check (holiday_reminder_days between 0 and 30),
  event_reminder_days smallint not null default 3 check (event_reminder_days between 0 and 30),
  notify_unmarked boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_user_settings_touch before update on public.user_settings
for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- 4. classes + 5. class_members
-- -----------------------------------------------------------------------------
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  college_name text not null,
  department text not null,
  division text not null,
  semester_label text not null,
  invite_code text not null unique check (invite_code ~ '^[A-Z0-9]{6,10}$'),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_classes_touch before update on public.classes
for each row execute function public.touch_updated_at();

create or replace function public.generate_invite_code()
returns text language plpgsql as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no O/0/I/1
  code text;
  i int;
begin
  loop
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.classes c where c.invite_code = code);
  end loop;
  return code;
end $$;

create table public.class_members (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'editor', 'member')),
  joined_at timestamptz not null default now(),
  constraint uq_class_member unique (class_id, user_id)
);

-- Membership checks as SECURITY DEFINER so RLS policies never recurse
create or replace function public.is_class_member(p_class_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.class_members cm
    where cm.class_id = p_class_id and cm.user_id = (select auth.uid())
  );
$$;

create or replace function public.can_edit_class(p_class_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.class_members cm
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
      and cm.role in ('owner', 'editor')
  );
$$;

-- -----------------------------------------------------------------------------
-- 6. subjects
-- -----------------------------------------------------------------------------
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  code text not null check (length(btrim(code)) > 0),
  faculty_name text not null default '',
  color_hex text not null default '#2563EB' check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  custom_target_pct numeric(5,2)
    check (custom_target_pct is null or (custom_target_pct > 0 and custom_target_pct <= 100)),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_user_sem_subject_code unique (user_id, semester_id, code)
);

create trigger trg_subjects_touch before update on public.subjects
for each row execute function public.touch_updated_at();

create index idx_subjects_user_semester on public.subjects(user_id, semester_id);

-- -----------------------------------------------------------------------------
-- 7. timetable_uploads (PDF / OCR provenance)
-- -----------------------------------------------------------------------------
create table public.timetable_uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  semester_id uuid references public.semesters(id) on delete set null,
  class_id uuid references public.classes(id) on delete set null,
  storage_path text not null,
  file_name text not null,
  mime_type text not null check (mime_type in
    ('application/pdf','image/png','image/jpeg','image/webp')),
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0),
  extraction_method text not null check (extraction_method in ('pdf_text','ocr','hybrid')),
  status text not null default 'pending_review'
    check (status in ('pending_review','confirmed','discarded')),
  raw_extracted_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 8. timetables (weekly template slots; personal or class-shared)
-- -----------------------------------------------------------------------------
create table public.timetables (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  subject_name_snapshot text not null,
  subject_code_snapshot text not null,
  faculty_name text not null default '',
  day_of_week smallint not null check (day_of_week between 0 and 6), -- 0=Sun .. 6=Sat
  start_time time not null,
  end_time time not null,
  classroom text,
  lecture_sequence smallint not null default 1 check (lecture_sequence >= 1),
  is_shared_template boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_slot_times check (end_time > start_time),
  constraint chk_shared_needs_class
    check (not is_shared_template or class_id is not null)
);

create trigger trg_timetables_touch before update on public.timetables
for each row execute function public.touch_updated_at();

create index idx_timetables_user_day on public.timetables(user_id, day_of_week);
create index idx_timetables_class on public.timetables(class_id) where class_id is not null;

-- no two active personal slots may overlap on the same day
-- A generated column may only use immutable functions, so the range is built
-- from timestamps plus intervals. The week starts on Monday 2000-01-03.
alter table public.timetables
  add column slot_range tsrange generated always as (
    tsrange(
      timestamp '2000-01-03 00:00:00'
        + make_interval(days => day_of_week::int)
        + make_interval(hours => extract(hour from start_time)::int,
                        mins => extract(minute from start_time)::int),
      timestamp '2000-01-03 00:00:00'
        + make_interval(days => day_of_week::int)
        + make_interval(hours => extract(hour from end_time)::int,
                        mins => extract(minute from end_time)::int),
      '[)')
  ) stored;

alter table public.timetables
  add constraint ex_timetables_no_overlap
  exclude using gist (
    user_id with =, slot_range with &&
  ) where (is_active and not is_shared_template);

-- -----------------------------------------------------------------------------
-- 9. lectures (concrete date instances)
-- -----------------------------------------------------------------------------
create table public.lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  timetable_id uuid references public.timetables(id) on delete set null,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  lecture_date date not null,
  start_time time not null,
  end_time time not null,
  classroom text,
  is_extra boolean not null default false,
  is_cancelled_override boolean not null default false,
  conducted_during_event boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_lecture_times check (end_time > start_time),
  constraint uq_lecture_id_user unique (id, user_id)
);

create trigger trg_lectures_touch before update on public.lectures
for each row execute function public.touch_updated_at();

create index idx_lectures_user_date on public.lectures(user_id, lecture_date);
create index idx_lectures_subject_date on public.lectures(subject_id, lecture_date);

-- duplicate prevention: one generated lecture per timetable slot per date
create unique index uq_lecture_slot_per_date
  on public.lectures(user_id, timetable_id, lecture_date)
  where timetable_id is not null;

-- -----------------------------------------------------------------------------
-- 10. attendance (rank: strictly private)
-- Composite FK guarantees attendance.user_id == lectures.user_id.
-- -----------------------------------------------------------------------------
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lecture_id uuid not null,
  status text not null check (status in (
    'present','absent','cancelled','holiday','college_event',
    'no_lecture_scheduled','extra_lecture'
  )),
  remarks text,
  source text not null default 'web' check (source in ('web','android','offline_replay')),
  marked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_attendance_user_lecture unique (user_id, lecture_id),
  constraint fk_attendance_lecture_owner
    foreign key (lecture_id, user_id) references public.lectures(id, user_id) on delete cascade
);

create trigger trg_attendance_touch before update on public.attendance
for each row execute function public.touch_updated_at();

create index idx_attendance_user_lecture on public.attendance(user_id, lecture_id);

-- -----------------------------------------------------------------------------
-- 11. attendance_audit_logs — written by trigger only (clients cannot forge)
-- -----------------------------------------------------------------------------
create table public.attendance_audit_logs (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid,                       -- kept after delete, no FK
  user_id uuid not null references public.profiles(id) on delete cascade,
  lecture_id uuid not null,
  action text not null check (action in ('insert','update','delete')),
  previous_status text,
  new_status text,
  previous_remarks text,
  new_remarks text,
  changed_by uuid references auth.users(id),
  changed_at timestamptz not null default now()
);

create index idx_audit_user_time on public.attendance_audit_logs(user_id, changed_at desc);
create index idx_audit_lecture on public.attendance_audit_logs(lecture_id);

create or replace function public.log_attendance_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.attendance_audit_logs
      (attendance_id, user_id, lecture_id, action, new_status, new_remarks, changed_by)
    values (new.id, new.user_id, new.lecture_id, 'insert', new.status, new.remarks, auth.uid());
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.attendance_audit_logs
      (attendance_id, user_id, lecture_id, action, previous_status, new_status,
       previous_remarks, new_remarks, changed_by)
    values (new.id, new.user_id, new.lecture_id, 'update', old.status, new.status,
            old.remarks, new.remarks, auth.uid());
    return new;
  else
    insert into public.attendance_audit_logs
      (attendance_id, user_id, lecture_id, action, previous_status, previous_remarks, changed_by)
    values (old.id, old.user_id, old.lecture_id, 'delete', old.status, old.remarks, auth.uid());
    return old;
  end if;
end $$;

create trigger trg_attendance_audit
after insert or update or delete on public.attendance
for each row execute function public.log_attendance_change();

-- -----------------------------------------------------------------------------
-- 12. holidays  13. events
-- -----------------------------------------------------------------------------
create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  semester_id uuid references public.semesters(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  title text not null,
  holiday_date date not null,
  end_date date not null,
  is_shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_holiday_dates check (end_date >= holiday_date),
  constraint chk_holiday_shared_needs_class check (not is_shared or class_id is not null)
);

create trigger trg_holidays_touch before update on public.holidays
for each row execute function public.touch_updated_at();

create index idx_holidays_user_date on public.holidays(user_id, holiday_date, end_date);
create index idx_holidays_class on public.holidays(class_id, holiday_date) where class_id is not null;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  semester_id uuid references public.semesters(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  title text not null,
  description text,
  event_date date not null,
  is_full_day boolean not null default true,
  start_time time,
  end_time time,
  is_shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_event_partial_times check (
    is_full_day or (start_time is not null and end_time is not null and end_time > start_time)
  ),
  constraint chk_event_shared_needs_class check (not is_shared or class_id is not null)
);

create trigger trg_events_touch before update on public.events
for each row execute function public.touch_updated_at();

create index idx_events_user_date on public.events(user_id, event_date);
create index idx_events_class on public.events(class_id, event_date) where class_id is not null;

-- -----------------------------------------------------------------------------
-- 14. review_periods  15. attendance_reports  16. notifications
-- -----------------------------------------------------------------------------
create table public.review_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  period_type text not null check (period_type in ('fifteen_day','monthly','semester','end_term')),
  period_index integer not null check (period_index >= 1),
  label text not null,
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default now(),
  constraint chk_review_period_dates check (end_date >= start_date),
  constraint uq_user_sem_period unique (user_id, semester_id, period_type, period_index)
);

create table public.attendance_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  review_period_id uuid references public.review_periods(id) on delete set null,
  report_type text not null check (report_type in ('fifteen_day','monthly','semester','end_term')),
  start_date date not null,
  end_date date not null,
  total_conducted integer not null default 0 check (total_conducted >= 0),
  total_attended integer not null default 0 check (total_attended >= 0),
  total_absent integer not null default 0 check (total_absent >= 0),
  attendance_percentage numeric(6,2) not null default 0.00
    check (attendance_percentage >= 0 and attendance_percentage <= 100),
  target_met boolean not null default false,
  payload_json jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_reports_touch before update on public.attendance_reports
for each row execute function public.touch_updated_at();

create index idx_reports_user_sem_type on public.attendance_reports(user_id, semester_id, report_type);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in (
    'low_attendance','below_target','safe_status','fifteen_day_review',
    'monthly_review','upcoming_holiday','upcoming_event','unmarked_lecture'
  )),
  title text not null,
  message text not null,
  related_date date,
  dedupe_key text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  constraint uq_notification_dedupe unique (user_id, dedupe_key)
);

create index idx_notifications_user_unread
  on public.notifications(user_id, is_read, created_at desc);

-- -----------------------------------------------------------------------------
-- RPC: class lifecycle and joining
-- -----------------------------------------------------------------------------
create or replace function public.create_class(
  p_name text, p_college text, p_department text,
  p_division text, p_semester_label text
) returns public.classes
language plpgsql security definer set search_path = public as $$
declare
  v_row public.classes;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.classes (name, college_name, department, division,
                              semester_label, invite_code, created_by)
  values (btrim(p_name), p_college, p_department, p_division, p_semester_label,
          public.generate_invite_code(), auth.uid())
  returning * into v_row;
  insert into public.class_members (class_id, user_id, role)
  values (v_row.id, auth.uid(), 'owner');
  return v_row;
end $$;

create or replace function public.join_class_by_code(p_code text)
returns public.classes
language plpgsql security definer set search_path = public as $$
declare v_row public.classes;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into v_row from public.classes
   where invite_code = upper(btrim(p_code));
  if not found then raise exception 'INVALID_INVITE_CODE'; end if;
  insert into public.class_members (class_id, user_id, role)
  values (v_row.id, auth.uid(), 'member')
  on conflict (class_id, user_id) do nothing;
  return v_row;
end $$;

-- -----------------------------------------------------------------------------
-- RPC: idempotent lecture materialisation for a date range
-- Never marks attendance, never touches existing rows.
-- -----------------------------------------------------------------------------
create or replace function public.ensure_lectures(
  p_semester_id uuid, p_from date, p_to date
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_inserted int := 0;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.semesters s
                 where s.id = p_semester_id and s.user_id = v_uid) then
    raise exception 'unknown semester';
  end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'bad range'; end if;

  with days as (
    select d::date as the_date
    from generate_series(p_from, p_to, interval '1 day') d
  ),
  candidates as (
    select d.the_date, t.*
    from days d
    join public.timetables t
      on t.user_id = v_uid
     and t.semester_id = p_semester_id
     and t.is_active
     and not t.is_shared_template
     and t.day_of_week = extract(dow from d.the_date)::int
    where d.the_date between (select s.start_date from public.semesters s where s.id = p_semester_id)
                         and (select s.end_date   from public.semesters s where s.id = p_semester_id)
  ),
  ins as (
    insert into public.lectures (user_id, semester_id, timetable_id, subject_id,
                                 lecture_date, start_time, end_time, classroom)
    select v_uid, p_semester_id, c.id, c.subject_id, c.the_date,
           c.start_time, c.end_time, c.classroom
    from candidates c
    where c.subject_id is not null
    on conflict do nothing
    returning 1
  )
  select count(*) into v_inserted from ins;
  return v_inserted;
end $$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.profiles                enable row level security;
alter table public.user_settings           enable row level security;
alter table public.semesters               enable row level security;
alter table public.classes                 enable row level security;
alter table public.class_members           enable row level security;
alter table public.subjects                enable row level security;
alter table public.timetable_uploads       enable row level security;
alter table public.timetables              enable row level security;
alter table public.lectures                enable row level security;
alter table public.attendance              enable row level security;
alter table public.attendance_audit_logs   enable row level security;
alter table public.holidays                enable row level security;
alter table public.events                  enable row level security;
alter table public.review_periods          enable row level security;
alter table public.attendance_reports      enable row level security;
alter table public.notifications           enable row level security;

-- Private, owner only
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- no client INSERT: rows come from handle_new_user(); no DELETE

create policy user_settings_all_own on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy semesters_all_own on public.semesters for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy subjects_all_own on public.subjects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy uploads_all_own on public.timetable_uploads for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy lectures_all_own on public.lectures for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy attendance_all_own on public.attendance for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy audit_select_own on public.attendance_audit_logs for select to authenticated
  using (user_id = (select auth.uid()));
-- no INSERT/UPDATE/DELETE policy: only the SECURITY DEFINER trigger writes here

create policy review_periods_all_own on public.review_periods for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy reports_all_own on public.attendance_reports for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy notifications_all_own on public.notifications for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Class groups: members read; only owner edits the group and roles
create policy classes_select_member on public.classes for select to authenticated
  using (created_by = (select auth.uid()) or public.is_class_member(id));
-- INSERT goes through create_class(); UPDATE via owner only
create policy classes_update_owner on public.classes for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

create policy class_members_select_group on public.class_members for select to authenticated
  using (public.is_class_member(class_id));
create policy class_members_delete_self on public.class_members for delete to authenticated
  using (user_id = (select auth.uid()) and role <> 'owner');
-- INSERT goes through join_class_by_code(); role changes via owner RPC

-- Shared templates/holidays/events: owner writes, owner or editors write shared rows,
-- members read shared rows
create policy timetables_select on public.timetables for select to authenticated
  using (
    user_id = (select auth.uid())
    or (is_shared_template and class_id is not null and public.is_class_member(class_id))
  );
create policy timetables_insert on public.timetables for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (class_id is null or not is_shared_template or public.can_edit_class(class_id))
  );
create policy timetables_update on public.timetables for update to authenticated
  using (user_id = (select auth.uid()) or (class_id is not null and public.can_edit_class(class_id)))
  with check (user_id = (select auth.uid()) or (class_id is not null and public.can_edit_class(class_id)));
create policy timetables_delete on public.timetables for delete to authenticated
  using (user_id = (select auth.uid()) or (class_id is not null and public.can_edit_class(class_id)));

create policy holidays_select on public.holidays for select to authenticated
  using (
    user_id = (select auth.uid())
    or (is_shared and class_id is not null and public.is_class_member(class_id))
  );
create policy holidays_insert on public.holidays for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (class_id is null or not is_shared or public.can_edit_class(class_id))
  );
create policy holidays_write on public.holidays for update to authenticated
  using (user_id = (select auth.uid()) or (class_id is not null and public.can_edit_class(class_id)))
  with check (user_id = (select auth.uid()) or (class_id is not null and public.can_edit_class(class_id)));
create policy holidays_delete on public.holidays for delete to authenticated
  using (user_id = (select auth.uid()) or (class_id is not null and public.can_edit_class(class_id)));

create policy events_select on public.events for select to authenticated
  using (
    user_id = (select auth.uid())
    or (is_shared and class_id is not null and public.is_class_member(class_id))
  );
create policy events_insert on public.events for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (class_id is null or not is_shared or public.can_edit_class(class_id))
  );
create policy events_write on public.events for update to authenticated
  using (user_id = (select auth.uid()) or (class_id is not null and public.can_edit_class(class_id)))
  with check (user_id = (select auth.uid()) or (class_id is not null and public.can_edit_class(class_id)));
create policy events_delete on public.events for delete to authenticated
  using (user_id = (select auth.uid()) or (class_id is not null and public.can_edit_class(class_id)));

-- -----------------------------------------------------------------------------
-- Storage: private bucket, path scoped to <user_id>/...
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('timetable-uploads', 'timetable-uploads', false, 10485760,
        array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy "uploads read own"
  on storage.objects for select to authenticated
  using (bucket_id = 'timetable-uploads'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "uploads write own"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'timetable-uploads'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "uploads delete own"
  on storage.objects for delete to authenticated
  using (bucket_id = 'timetable-uploads'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- -----------------------------------------------------------------------------
-- Profile bootstrap trigger (create after user_settings exists)
-- -----------------------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
