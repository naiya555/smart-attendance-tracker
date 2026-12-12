-- =============================================================================
-- 0002 academics: classes, subjects, timetable slots, lectures, attendance,
-- audit trail, the class/lecture RPCs and their RLS.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. subjects
-- -----------------------------------------------------------------------------
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  code text not null check (length(btrim(code)) > 0),
  faculty_name text not null default '',
  color_hex text not null default '#2563EB' check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  custom_target_pct numeric(5, 2)
    check (custom_target_pct is null or (custom_target_pct > 0 and custom_target_pct <= 100)),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_user_sem_subject_code unique (user_id, semester_id, code)
);

drop trigger if exists trg_subjects_touch on public.subjects;
create trigger trg_subjects_touch
before update on public.subjects
for each row execute function public.touch_updated_at();

create index if not exists idx_subjects_user_semester
  on public.subjects (user_id, semester_id);

-- -----------------------------------------------------------------------------
-- 2. classes + class_members
-- -----------------------------------------------------------------------------
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  college_name text not null,
  department text not null,
  division text not null,
  semester_label text not null,
  invite_code text not null unique check (invite_code ~ '^[A-Z0-9]{6,10}$'),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_classes_touch on public.classes;
create trigger trg_classes_touch
before update on public.classes
for each row execute function public.touch_updated_at();

create or replace function public.generate_invite_code()
returns text
language plpgsql
as $$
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
end;
$$;

create table if not exists public.class_members (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'editor', 'member')),
  joined_at timestamptz not null default now(),
  constraint uq_class_member unique (class_id, user_id)
);

create index if not exists idx_class_members_user on public.class_members (user_id);
create index if not exists idx_class_members_class on public.class_members (class_id);

-- Membership checks are SECURITY DEFINER so RLS policies never recurse.
create or replace function public.is_class_member(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.class_members cm
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function public.can_edit_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.class_members cm
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
      and cm.role in ('owner', 'editor')
  );
$$;

-- -----------------------------------------------------------------------------
-- 3. timetable_uploads (PDF / OCR provenance)
-- -----------------------------------------------------------------------------
create table if not exists public.timetable_uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  semester_id uuid references public.semesters (id) on delete set null,
  class_id uuid references public.classes (id) on delete set null,
  storage_path text not null,
  file_name text not null,
  mime_type text not null check (
    mime_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')
  ),
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0),
  extraction_method text not null check (extraction_method in ('pdf_text', 'ocr', 'hybrid')),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'confirmed', 'discarded')),
  raw_extracted_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 4. timetables: weekly template slots (personal or class-shared)
-- -----------------------------------------------------------------------------
create table if not exists public.timetables (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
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
  constraint chk_shared_needs_class check (not is_shared_template or class_id is not null)
);

drop trigger if exists trg_timetables_touch on public.timetables;
create trigger trg_timetables_touch
before update on public.timetables
for each row execute function public.touch_updated_at();

create index if not exists idx_timetables_user_day
  on public.timetables (user_id, day_of_week);
create index if not exists idx_timetables_class
  on public.timetables (class_id) where class_id is not null;

-- A fixed week (Mon 2000-01-03 + day_of_week) gives every slot a stable
-- time range, so overlaps can be compared with a GiST exclusion constraint.
-- The expression uses only immutable parts, which a generated column requires.
alter table public.timetables
  add column if not exists slot_range tsrange generated always as (
    tsrange(
      timestamp '2000-01-03 00:00:00'
        + make_interval(days => day_of_week::int)
        + make_interval(
            hours => extract(hour from start_time)::int,
            mins => extract(minute from start_time)::int
          ),
      timestamp '2000-01-03 00:00:00'
        + make_interval(days => day_of_week::int)
        + make_interval(
            hours => extract(hour from end_time)::int,
            mins => extract(minute from end_time)::int
          ),
      '[)'
    )
  ) stored;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ex_timetables_no_overlap'
  ) then
    alter table public.timetables
      add constraint ex_timetables_no_overlap
      exclude using gist (user_id with =, slot_range with &&)
      where (is_active and not is_shared_template);
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. lectures: concrete date instances
-- -----------------------------------------------------------------------------
create table if not exists public.lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  timetable_id uuid references public.timetables (id) on delete set null,
  subject_id uuid not null references public.subjects (id) on delete cascade,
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

drop trigger if exists trg_lectures_touch on public.lectures;
create trigger trg_lectures_touch
before update on public.lectures
for each row execute function public.touch_updated_at();

create index if not exists idx_lectures_user_date
  on public.lectures (user_id, lecture_date);
create index if not exists idx_lectures_subject_date
  on public.lectures (subject_id, lecture_date);

-- one generated lecture per timetable slot per date
create unique index if not exists uq_lecture_slot_per_date
  on public.lectures (user_id, timetable_id, lecture_date)
  where timetable_id is not null;

-- -----------------------------------------------------------------------------
-- 6. attendance (strictly private)
-- The composite FK guarantees attendance.user_id = lectures.user_id.
-- -----------------------------------------------------------------------------
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  lecture_id uuid not null,
  status text not null check (
    status in (
      'present', 'absent', 'cancelled', 'holiday', 'college_event',
      'no_lecture_scheduled', 'extra_lecture'
    )
  ),
  remarks text,
  source text not null default 'web' check (source in ('web', 'android', 'offline_replay')),
  marked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_attendance_user_lecture unique (user_id, lecture_id),
  constraint fk_attendance_lecture_owner
    foreign key (lecture_id, user_id) references public.lectures (id, user_id)
    on delete cascade
);

drop trigger if exists trg_attendance_touch on public.attendance;
create trigger trg_attendance_touch
before update on public.attendance
for each row execute function public.touch_updated_at();

create index if not exists idx_attendance_user_lecture
  on public.attendance (user_id, lecture_id);

-- -----------------------------------------------------------------------------
-- 7. attendance_audit_logs: written by trigger only, so clients cannot forge
-- -----------------------------------------------------------------------------
create table if not exists public.attendance_audit_logs (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid, -- kept after delete, so no FK
  user_id uuid not null references public.profiles (id) on delete cascade,
  lecture_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  previous_status text,
  new_status text,
  previous_remarks text,
  new_remarks text,
  changed_by uuid references auth.users (id),
  changed_at timestamptz not null default now()
);

create index if not exists idx_audit_user_time
  on public.attendance_audit_logs (user_id, changed_at desc);
create index if not exists idx_audit_lecture
  on public.attendance_audit_logs (lecture_id);

create or replace function public.log_attendance_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- clock_timestamp(), not now(): several writes can land in one transaction,
  -- and the audit trail must still keep its order.
  if tg_op = 'INSERT' then
    insert into public.attendance_audit_logs
      (attendance_id, user_id, lecture_id, action, new_status, new_remarks,
       changed_by, changed_at)
    values (new.id, new.user_id, new.lecture_id, 'insert', new.status, new.remarks,
            auth.uid(), clock_timestamp());
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.attendance_audit_logs
      (attendance_id, user_id, lecture_id, action, previous_status, new_status,
       previous_remarks, new_remarks, changed_by, changed_at)
    values (new.id, new.user_id, new.lecture_id, 'update', old.status, new.status,
            old.remarks, new.remarks, auth.uid(), clock_timestamp());
    return new;
  else
    insert into public.attendance_audit_logs
      (attendance_id, user_id, lecture_id, action, previous_status, previous_remarks,
       changed_by, changed_at)
    values (old.id, old.user_id, old.lecture_id, 'delete', old.status, old.remarks,
            auth.uid(), clock_timestamp());
    return old;
  end if;
end;
$$;

drop trigger if exists trg_attendance_audit on public.attendance;
create trigger trg_attendance_audit
after insert or update or delete on public.attendance
for each row execute function public.log_attendance_change();

-- -----------------------------------------------------------------------------
-- 8. RPC: class lifecycle
-- -----------------------------------------------------------------------------
create or replace function public.create_class(
  p_name text,
  p_college text,
  p_department text,
  p_division text,
  p_semester_label text
)
returns public.classes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.classes;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  insert into public.classes
    (name, college_name, department, division, semester_label, invite_code, created_by)
  values
    (btrim(p_name), p_college, p_department, p_division, p_semester_label,
     public.generate_invite_code(), auth.uid())
  returning * into v_row;

  insert into public.class_members (class_id, user_id, role)
  values (v_row.id, auth.uid(), 'owner');

  return v_row;
end;
$$;

create or replace function public.join_class_by_code(p_code text)
returns public.classes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.classes;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into v_row
  from public.classes
  where invite_code = upper(btrim(p_code));

  if not found then
    raise exception 'INVALID_INVITE_CODE';
  end if;

  -- role is always 'member': a client cannot join as owner or editor
  insert into public.class_members (class_id, user_id, role)
  values (v_row.id, auth.uid(), 'member')
  on conflict (class_id, user_id) do nothing;

  return v_row;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. RPC: idempotent lecture materialisation for a date range.
-- Never marks attendance and never touches existing rows.
-- -----------------------------------------------------------------------------
create or replace function public.ensure_lectures(
  p_semester_id uuid,
  p_from date,
  p_to date
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted int := 0;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  if not exists (
    select 1 from public.semesters s where s.id = p_semester_id and s.user_id = v_uid
  ) then
    raise exception 'unknown semester';
  end if;

  if p_to < p_from or p_to - p_from > 400 then
    raise exception 'bad range';
  end if;

  with days as (
    select d::date as the_date
    from generate_series(p_from, p_to, interval '1 day') d
  ),
  candidates as (
    select
      d.the_date,
      t.id as timetable_id,
      t.subject_id,
      t.start_time,
      t.end_time,
      t.classroom
    from days d
    join public.timetables t
      on t.user_id = v_uid
     and t.semester_id = p_semester_id
     and t.is_active
     and not t.is_shared_template
     and t.day_of_week = extract(dow from d.the_date)::int
    where d.the_date between
            (select s.start_date from public.semesters s where s.id = p_semester_id)
        and (select s.end_date from public.semesters s where s.id = p_semester_id)
  ),
  ins as (
    insert into public.lectures
      (user_id, semester_id, timetable_id, subject_id,
       lecture_date, start_time, end_time, classroom)
    select v_uid, p_semester_id, c.timetable_id, c.subject_id, c.the_date,
           c.start_time, c.end_time, c.classroom
    from candidates c
    where c.subject_id is not null
    on conflict do nothing
    returning 1
  )
  select count(*) into v_inserted from ins;

  return v_inserted;
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. RLS for the academics tables
-- -----------------------------------------------------------------------------
alter table public.subjects enable row level security;
alter table public.timetable_uploads enable row level security;
alter table public.timetables enable row level security;
alter table public.lectures enable row level security;
alter table public.attendance enable row level security;
alter table public.attendance_audit_logs enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;

drop policy if exists subjects_all_own on public.subjects;
create policy subjects_all_own on public.subjects
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists uploads_all_own on public.timetable_uploads;
create policy uploads_all_own on public.timetable_uploads
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists lectures_all_own on public.lectures;
create policy lectures_all_own on public.lectures
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists attendance_all_own on public.attendance;
create policy attendance_all_own on public.attendance
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists audit_select_own on public.attendance_audit_logs;
create policy audit_select_own on public.attendance_audit_logs
  for select to authenticated
  using (user_id = (select auth.uid()));
-- no INSERT/UPDATE/DELETE policy: only the SECURITY DEFINER trigger writes here

-- Class groups: members read, the owner edits the group itself.
drop policy if exists classes_select_member on public.classes;
create policy classes_select_member on public.classes
  for select to authenticated
  using (created_by = (select auth.uid()) or public.is_class_member(id));

drop policy if exists classes_update_owner on public.classes;
create policy classes_update_owner on public.classes
  for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

drop policy if exists class_members_select_group on public.class_members;
create policy class_members_select_group on public.class_members
  for select to authenticated
  using (public.is_class_member(class_id));

drop policy if exists class_members_delete_self on public.class_members;
create policy class_members_delete_self on public.class_members
  for delete to authenticated
  using (user_id = (select auth.uid()) and role <> 'owner');

-- Shared templates: members read shared rows, owner/editor write them.
drop policy if exists timetables_select on public.timetables;
create policy timetables_select on public.timetables
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (is_shared_template and class_id is not null and public.is_class_member(class_id))
  );

drop policy if exists timetables_insert on public.timetables;
create policy timetables_insert on public.timetables
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (class_id is null or not is_shared_template or public.can_edit_class(class_id))
  );

drop policy if exists timetables_update on public.timetables;
create policy timetables_update on public.timetables
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or (class_id is not null and public.can_edit_class(class_id))
  )
  with check (
    user_id = (select auth.uid())
    or (class_id is not null and public.can_edit_class(class_id))
  );

drop policy if exists timetables_delete on public.timetables;
create policy timetables_delete on public.timetables
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (class_id is not null and public.can_edit_class(class_id))
  );
