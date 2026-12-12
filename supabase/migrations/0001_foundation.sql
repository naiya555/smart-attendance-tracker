-- =============================================================================
-- 0001 foundation: extensions, shared helpers, profiles, settings, semesters
-- Safe to run once. Additive only.
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- -----------------------------------------------------------------------------
-- Shared helper: keep updated_at honest on every update.
-- -----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  roll_number text,
  college_name text not null default '',
  department text not null default '',
  division text not null default '',
  current_semester_id uuid,
  target_percentage numeric(5, 2) not null default 80.00
    check (target_percentage > 0 and target_percentage <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch
before update on public.profiles
for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- 2. user_settings: thresholds and reminder preferences (Settings screen)
-- -----------------------------------------------------------------------------
create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  target_percentage numeric(5, 2) not null default 80.00
    check (target_percentage > 0 and target_percentage <= 100),
  warning_threshold numeric(5, 2) not null default 75.00
    check (warning_threshold > 0 and warning_threshold <= 100),
  safe_margin numeric(5, 2) not null default 5.00
    check (safe_margin >= 0 and safe_margin <= 100),
  review_reminder_days smallint not null default 2
    check (review_reminder_days between 0 and 14),
  unmarked_reminder_hour smallint not null default 18
    check (unmarked_reminder_hour between 0 and 23),
  holiday_reminder_days smallint not null default 3
    check (holiday_reminder_days between 0 and 30),
  event_reminder_days smallint not null default 3
    check (event_reminder_days between 0 and 30),
  notify_unmarked boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_settings_touch on public.user_settings;
create trigger trg_user_settings_touch
before update on public.user_settings
for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- 3. semesters
-- -----------------------------------------------------------------------------
create table if not exists public.semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  academic_year text not null,
  start_date date not null,
  end_date date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_semester_dates check (end_date >= start_date)
);

drop trigger if exists trg_semesters_touch on public.semesters;
create trigger trg_semesters_touch
before update on public.semesters
for each row execute function public.touch_updated_at();

create index if not exists idx_semesters_user on public.semesters (user_id);

-- profiles -> semesters link (created after semesters exists)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'fk_profiles_active_semester'
  ) then
    alter table public.profiles
      add constraint fk_profiles_active_semester
      foreign key (current_semester_id) references public.semesters (id) on delete set null;
  end if;
end;
$$;

-- a profile may only point at a semester it owns
create or replace function public.check_profile_semester_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.current_semester_id is not null
     and not exists (
       select 1 from public.semesters s
       where s.id = new.current_semester_id and s.user_id = new.id
     ) then
    raise exception 'semester % does not belong to this profile', new.current_semester_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_semester_owner on public.profiles;
create trigger trg_profiles_semester_owner
before insert or update of current_semester_id on public.profiles
for each row execute function public.check_profile_semester_owner();

-- -----------------------------------------------------------------------------
-- 4. Row Level Security: private, owner only
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.semesters enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
-- no client INSERT: rows come from handle_new_user(); no DELETE policy.

drop policy if exists user_settings_all_own on public.user_settings;
create policy user_settings_all_own on public.user_settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists semesters_all_own on public.semesters;
create policy semesters_all_own on public.semesters
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- 5. Bootstrap: new auth user -> empty profile + default settings
-- No fabricated personal data: only an empty name and the documented defaults.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), '')
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
