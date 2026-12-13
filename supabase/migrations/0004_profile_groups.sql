-- =============================================================================
-- 0004 profile, semesters and class-group management
-- Adds the rules and RPCs Phase 3 needs. Structure only, no seed rows.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. One active semester per student.
-- The trigger switches the others off, so a client cannot leave two active.
-- -----------------------------------------------------------------------------
create or replace function public.enforce_single_active_semester()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A nested run would re-update rows the outer statement is already changing.
  if new.is_active and pg_trigger_depth() = 1 then
    update public.semesters
       set is_active = false
     where user_id = new.user_id
       and id <> new.id
       and is_active;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_semesters_single_active on public.semesters;
create trigger trg_semesters_single_active
before insert or update of is_active on public.semesters
for each row execute function public.enforce_single_active_semester();

-- -----------------------------------------------------------------------------
-- 2. Activate a semester: one call switches the active flag and the profile
-- pointer together, so the two can never disagree.
-- -----------------------------------------------------------------------------
create or replace function public.activate_semester(p_semester_id uuid)
returns public.semesters
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.semesters;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into v_row
  from public.semesters
  where id = p_semester_id and user_id = auth.uid();

  if not found then
    raise exception 'UNKNOWN_SEMESTER';
  end if;

  -- Two statements, not one: a single multi-row update would make the
  -- single-active trigger touch rows the same command is already changing.
  update public.semesters
     set is_active = false
   where user_id = auth.uid()
     and id <> p_semester_id;

  update public.semesters
     set is_active = true
   where id = p_semester_id
     and user_id = auth.uid();

  update public.profiles
     set current_semester_id = p_semester_id
   where id = auth.uid();

  select * into v_row from public.semesters where id = p_semester_id;
  return v_row;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Rotate the invite code. Owner only: a member must not be able to lock
-- classmates out of the group.
-- -----------------------------------------------------------------------------
create or replace function public.rotate_invite_code(p_class_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select created_by into v_owner from public.classes where id = p_class_id;
  if not found then
    raise exception 'UNKNOWN_CLASS';
  end if;
  if v_owner <> auth.uid() then
    raise exception 'NOT_CLASS_OWNER';
  end if;

  v_code := public.generate_invite_code();
  update public.classes set invite_code = v_code where id = p_class_id;
  return v_code;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Role management. Owner only, and the owner's own role cannot be changed.
-- class_members has no client UPDATE policy, so this function is the only path.
-- -----------------------------------------------------------------------------
create or replace function public.set_class_member_role(
  p_class_id uuid,
  p_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if p_role not in ('editor', 'member') then
    raise exception 'BAD_ROLE';
  end if;

  select created_by into v_owner from public.classes where id = p_class_id;
  if not found then
    raise exception 'UNKNOWN_CLASS';
  end if;
  if v_owner <> auth.uid() then
    raise exception 'NOT_CLASS_OWNER';
  end if;
  if p_user_id = v_owner then
    raise exception 'OWNER_ROLE_LOCKED';
  end if;

  select role into v_role
  from public.class_members
  where class_id = p_class_id and user_id = p_user_id;

  if not found then
    raise exception 'NOT_A_MEMBER';
  end if;

  update public.class_members
     set role = p_role
   where class_id = p_class_id and user_id = p_user_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Remove a member (owner) and leave a class (self). The owner cannot leave
-- or be removed: the group would have no owner.
-- -----------------------------------------------------------------------------
create or replace function public.remove_class_member(p_class_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select created_by into v_owner from public.classes where id = p_class_id;
  if not found then
    raise exception 'UNKNOWN_CLASS';
  end if;
  if v_owner <> auth.uid() then
    raise exception 'NOT_CLASS_OWNER';
  end if;
  if p_user_id = v_owner then
    raise exception 'OWNER_CANNOT_LEAVE';
  end if;

  select role into v_role
  from public.class_members
  where class_id = p_class_id and user_id = p_user_id;

  if not found then
    raise exception 'NOT_A_MEMBER';
  end if;

  delete from public.class_members
  where class_id = p_class_id and user_id = p_user_id;
end;
$$;

create or replace function public.leave_class(p_class_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select role into v_role
  from public.class_members
  where class_id = p_class_id and user_id = auth.uid();

  if not found then
    raise exception 'NOT_A_MEMBER';
  end if;
  if v_role = 'owner' then
    raise exception 'OWNER_CANNOT_LEAVE';
  end if;

  delete from public.class_members
  where class_id = p_class_id and user_id = auth.uid();
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Member directory for the group screen.
-- Profiles stay owner-only, so classmates can only see the name, role and join
-- date of people in their own group. No other profile field is exposed.
-- -----------------------------------------------------------------------------
create or replace function public.class_member_directory(p_class_id uuid)
returns table (
  user_id uuid,
  full_name text,
  role text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_A_MEMBER';
  end if;

  -- Same rule as the select policy: a member, or the group's creator.
  if not public.is_class_member(p_class_id)
     and not exists (
       select 1 from public.classes c
       where c.id = p_class_id and c.created_by = auth.uid()
     ) then
    raise exception 'NOT_A_MEMBER';
  end if;

  return query
    select cm.user_id, p.full_name, cm.role, cm.joined_at
    from public.class_members cm
    join public.profiles p on p.id = cm.user_id
    where cm.class_id = p_class_id
    order by
      case cm.role when 'owner' then 0 when 'editor' then 1 else 2 end,
      cm.joined_at;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Execute rights: signed-in users only.
-- -----------------------------------------------------------------------------
revoke all on function public.activate_semester(uuid) from public;
revoke all on function public.rotate_invite_code(uuid) from public;
revoke all on function public.set_class_member_role(uuid, uuid, text) from public;
revoke all on function public.remove_class_member(uuid, uuid) from public;
revoke all on function public.leave_class(uuid) from public;
revoke all on function public.class_member_directory(uuid) from public;

grant execute on function public.activate_semester(uuid) to authenticated;
grant execute on function public.rotate_invite_code(uuid) to authenticated;
grant execute on function public.set_class_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_class_member(uuid, uuid) to authenticated;
grant execute on function public.leave_class(uuid) to authenticated;
grant execute on function public.class_member_directory(uuid) to authenticated;
