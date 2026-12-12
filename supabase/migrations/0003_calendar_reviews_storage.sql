-- =============================================================================
-- 0003 calendar, reviews, reports, notifications, storage and their RLS
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. holidays
-- -----------------------------------------------------------------------------
create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  semester_id uuid references public.semesters (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
  title text not null,
  holiday_date date not null,
  end_date date not null,
  is_shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_holiday_dates check (end_date >= holiday_date),
  constraint chk_holiday_shared_needs_class check (not is_shared or class_id is not null)
);

drop trigger if exists trg_holidays_touch on public.holidays;
create trigger trg_holidays_touch
before update on public.holidays
for each row execute function public.touch_updated_at();

create index if not exists idx_holidays_user_date
  on public.holidays (user_id, holiday_date, end_date);
create index if not exists idx_holidays_class
  on public.holidays (class_id, holiday_date) where class_id is not null;

-- -----------------------------------------------------------------------------
-- 2. events
-- -----------------------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  semester_id uuid references public.semesters (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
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

drop trigger if exists trg_events_touch on public.events;
create trigger trg_events_touch
before update on public.events
for each row execute function public.touch_updated_at();

create index if not exists idx_events_user_date
  on public.events (user_id, event_date);
create index if not exists idx_events_class
  on public.events (class_id, event_date) where class_id is not null;

-- -----------------------------------------------------------------------------
-- 3. review_periods
-- -----------------------------------------------------------------------------
create table if not exists public.review_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  period_type text not null check (period_type in ('fifteen_day', 'monthly', 'semester', 'end_term')),
  period_index integer not null check (period_index >= 1),
  label text not null,
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default now(),
  constraint chk_review_period_dates check (end_date >= start_date),
  constraint uq_user_sem_period unique (user_id, semester_id, period_type, period_index)
);

-- -----------------------------------------------------------------------------
-- 4. attendance_reports (saved snapshots for history and export)
-- -----------------------------------------------------------------------------
create table if not exists public.attendance_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  review_period_id uuid references public.review_periods (id) on delete set null,
  report_type text not null check (report_type in ('fifteen_day', 'monthly', 'semester', 'end_term')),
  start_date date not null,
  end_date date not null,
  total_conducted integer not null default 0 check (total_conducted >= 0),
  total_attended integer not null default 0 check (total_attended >= 0),
  total_absent integer not null default 0 check (total_absent >= 0),
  attendance_percentage numeric(6, 2) not null default 0.00
    check (attendance_percentage >= 0 and attendance_percentage <= 100),
  target_met boolean not null default false,
  payload_json jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_reports_touch on public.attendance_reports;
create trigger trg_reports_touch
before update on public.attendance_reports
for each row execute function public.touch_updated_at();

create index if not exists idx_reports_user_sem_type
  on public.attendance_reports (user_id, semester_id, report_type);

-- -----------------------------------------------------------------------------
-- 5. notifications (deduplicated by dedupe_key)
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category text not null check (
    category in (
      'low_attendance', 'below_target', 'safe_status', 'fifteen_day_review',
      'monthly_review', 'upcoming_holiday', 'upcoming_event', 'unmarked_lecture'
    )
  ),
  title text not null,
  message text not null,
  related_date date,
  dedupe_key text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  constraint uq_notification_dedupe unique (user_id, dedupe_key)
);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, is_read, created_at desc);

-- -----------------------------------------------------------------------------
-- 6. RLS
-- -----------------------------------------------------------------------------
alter table public.holidays enable row level security;
alter table public.events enable row level security;
alter table public.review_periods enable row level security;
alter table public.attendance_reports enable row level security;
alter table public.notifications enable row level security;

drop policy if exists review_periods_all_own on public.review_periods;
create policy review_periods_all_own on public.review_periods
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists reports_all_own on public.attendance_reports;
create policy reports_all_own on public.attendance_reports
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists notifications_all_own on public.notifications;
create policy notifications_all_own on public.notifications
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Holidays: members read shared rows, owner/editor write them.
drop policy if exists holidays_select on public.holidays;
create policy holidays_select on public.holidays
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (is_shared and class_id is not null and public.is_class_member(class_id))
  );

drop policy if exists holidays_insert on public.holidays;
create policy holidays_insert on public.holidays
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (class_id is null or not is_shared or public.can_edit_class(class_id))
  );

drop policy if exists holidays_write on public.holidays;
create policy holidays_write on public.holidays
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or (class_id is not null and public.can_edit_class(class_id))
  )
  with check (
    user_id = (select auth.uid())
    or (class_id is not null and public.can_edit_class(class_id))
  );

drop policy if exists holidays_delete on public.holidays;
create policy holidays_delete on public.holidays
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (class_id is not null and public.can_edit_class(class_id))
  );

-- Events: same shape as holidays.
drop policy if exists events_select on public.events;
create policy events_select on public.events
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (is_shared and class_id is not null and public.is_class_member(class_id))
  );

drop policy if exists events_insert on public.events;
create policy events_insert on public.events
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (class_id is null or not is_shared or public.can_edit_class(class_id))
  );

drop policy if exists events_write on public.events;
create policy events_write on public.events
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or (class_id is not null and public.can_edit_class(class_id))
  )
  with check (
    user_id = (select auth.uid())
    or (class_id is not null and public.can_edit_class(class_id))
  );

drop policy if exists events_delete on public.events;
create policy events_delete on public.events
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (class_id is not null and public.can_edit_class(class_id))
  );

-- -----------------------------------------------------------------------------
-- 7. Storage: private bucket, path scoped to <user_id>/...
-- On hosted Supabase the storage schema and its helper functions already exist.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'timetable-uploads',
  'timetable-uploads',
  false,
  10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "uploads read own" on storage.objects;
create policy "uploads read own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'timetable-uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "uploads write own" on storage.objects;
create policy "uploads write own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'timetable-uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "uploads delete own" on storage.objects;
create policy "uploads delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'timetable-uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
