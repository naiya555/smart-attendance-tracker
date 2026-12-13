-- =============================================================================
-- Local verification of migration 0004 (Phase 3 rules). Run after 10_verify.sql,
-- which leaves user A owning class ABC23456 and user B joined as a member.
-- =============================================================================
\set ON_ERROR_STOP on

-- -----------------------------------------------------------------------------
-- Fixture: `create_class()` writes the owner membership row in production. The
-- class in 10_verify came from a direct insert, so add the row here.
-- -----------------------------------------------------------------------------
insert into public.class_members (class_id, user_id, role)
values ('88888888-8888-8888-8888-888888888888',
        '11111111-1111-1111-1111-111111111111', 'owner')
on conflict (class_id, user_id) do nothing;

-- -----------------------------------------------------------------------------
-- One active semester per student
-- -----------------------------------------------------------------------------
insert into public.semesters (id, user_id, name, academic_year, start_date, end_date)
values ('99999999-9999-9999-9999-999999999999',
        '11111111-1111-1111-1111-111111111111',
        'Semester 6', '2026-27', '2027-01-05', '2027-05-30');

do $$
declare
  v_active int;
begin
  select count(*) into v_active
  from public.semesters
  where user_id = '11111111-1111-1111-1111-111111111111' and is_active;

  if v_active <> 1 then
    raise exception 'FAIL: % active semesters for one user', v_active;
  end if;

  if not (select is_active from public.semesters
           where id = '99999999-9999-9999-9999-999999999999') then
    raise exception 'FAIL: the new semester should be the active one';
  end if;

  raise notice 'PASS: exactly one active semester per student';
end;
$$;

-- -----------------------------------------------------------------------------
-- activate_semester switches the flag and the profile pointer together
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

do $$
declare
  v_active uuid;
  v_pointer uuid;
begin
  perform public.activate_semester('33333333-3333-3333-3333-333333333333');

  select id into v_active from public.semesters
   where user_id = '11111111-1111-1111-1111-111111111111' and is_active;
  select current_semester_id into v_pointer from public.profiles
   where id = '11111111-1111-1111-1111-111111111111';

  if v_active is distinct from v_pointer then
    raise exception 'FAIL: active semester % but profile points at %', v_active, v_pointer;
  end if;

  if v_active <> '33333333-3333-3333-3333-333333333333' then
    raise exception 'FAIL: activated the wrong semester';
  end if;

  raise notice 'PASS: activate_semester keeps flag and profile in step';
end;
$$;

-- -----------------------------------------------------------------------------
-- B cannot activate or point at A's semester (RLS test 12)
-- -----------------------------------------------------------------------------
reset role;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';

do $$
begin
  begin
    perform public.activate_semester('33333333-3333-3333-3333-333333333333');
    raise exception 'FAIL: B activated A''s semester';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then
        raise;
      end if;
      if sqlerrm <> 'UNKNOWN_SEMESTER' then
        raise exception 'FAIL: unexpected error %', sqlerrm;
      end if;
      raise notice 'PASS: B cannot activate A''s semester';
  end;

  begin
    update public.profiles
       set current_semester_id = '33333333-3333-3333-3333-333333333333'
     where id = '22222222-2222-2222-2222-222222222222';
    raise exception 'FAIL: B pointed at a semester it does not own';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then
        raise;
      end if;
      raise notice 'PASS: semester ownership trigger rejected B (%)', sqlerrm;
  end;
end;
$$;

-- -----------------------------------------------------------------------------
-- Invite code rotation: member refused, owner allowed
-- -----------------------------------------------------------------------------
do $$
declare
  v_before text;
begin
  begin
    perform public.rotate_invite_code('88888888-8888-8888-8888-888888888888');
    raise exception 'FAIL: a member rotated the invite code';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then
        raise;
      end if;
      if sqlerrm <> 'NOT_CLASS_OWNER' then
        raise exception 'FAIL: unexpected error %', sqlerrm;
      end if;
      raise notice 'PASS: member cannot rotate the invite code';
  end;

  select invite_code into v_before
  from public.classes where id = '88888888-8888-8888-8888-888888888888';
  raise notice 'PASS: code still %', v_before;
end;
$$;

reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

do $$
declare
  v_new text;
begin
  v_new := public.rotate_invite_code('88888888-8888-8888-8888-888888888888');

  if v_new !~ '^[A-Z0-9]{6,10}$' then
    raise exception 'FAIL: rotated code has a bad shape: %', v_new;
  end if;
  if v_new = 'ABC23456' then
    raise exception 'FAIL: the code did not change';
  end if;

  raise notice 'PASS: owner rotated the invite code to %', v_new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Role management (RLS test 7)
-- -----------------------------------------------------------------------------
do $$
declare
  v_role text;
  v_count int;
begin
  perform public.set_class_member_role(
    '88888888-8888-8888-8888-888888888888',
    '22222222-2222-2222-2222-222222222222',
    'editor'
  );

  select role into v_role from public.class_members
   where class_id = '88888888-8888-8888-8888-888888888888'
     and user_id = '22222222-2222-2222-2222-222222222222';
  if v_role <> 'editor' then
    raise exception 'FAIL: role is % after promotion', v_role;
  end if;

  begin
    perform public.set_class_member_role(
      '88888888-8888-8888-8888-888888888888',
      '11111111-1111-1111-1111-111111111111',
      'member'
    );
    raise exception 'FAIL: the owner changed its own role';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then
        raise;
      end if;
      if sqlerrm <> 'OWNER_ROLE_LOCKED' then
        raise exception 'FAIL: unexpected error %', sqlerrm;
      end if;
  end;

  -- A direct update must change nothing: there is no client UPDATE policy.
  update public.class_members
     set role = 'owner'
   where class_id = '88888888-8888-8888-8888-888888888888'
     and user_id = '22222222-2222-2222-2222-222222222222';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL: direct role update changed % rows', v_count;
  end if;

  raise notice 'PASS: role changes go through the owner RPC only';
end;
$$;

-- -----------------------------------------------------------------------------
-- Member directory: names for classmates only
-- -----------------------------------------------------------------------------
do $$
declare
  v_rows int;
begin
  select count(*) into v_rows
  from public.class_member_directory('88888888-8888-8888-8888-888888888888');

  if v_rows <> 2 then
    raise exception 'FAIL: directory returned % rows (expected 2)', v_rows;
  end if;

  raise notice 'PASS: owner reads the member directory';
end;
$$;

-- -----------------------------------------------------------------------------
-- Leave the class (RLS test 8): access to the group disappears at once
-- -----------------------------------------------------------------------------
reset role;
-- B loses read access on leaving, so keep the rotated code in a temp table.
create temp table _test_class_code as
  select invite_code from public.classes where id = '88888888-8888-8888-8888-888888888888';
grant select on _test_class_code to authenticated;

set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';

do $$
declare
  v_classes int;
begin
  perform public.leave_class('88888888-8888-8888-8888-888888888888');

  select count(*) into v_classes from public.classes;
  if v_classes <> 0 then
    raise exception 'FAIL: B still reads % classes after leaving', v_classes;
  end if;

  begin
    perform public.class_member_directory('88888888-8888-8888-8888-888888888888');
    raise exception 'FAIL: B still reads the member directory after leaving';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then
        raise;
      end if;
      if sqlerrm <> 'NOT_A_MEMBER' then
        raise exception 'FAIL: unexpected error %', sqlerrm;
      end if;
  end;

  raise notice 'PASS: leaving removes read access';
end;
$$;

-- -----------------------------------------------------------------------------
-- Owner cannot leave; owner can remove a member
-- -----------------------------------------------------------------------------
do $$
begin
  perform public.join_class_by_code((select invite_code from _test_class_code));
  raise notice 'PASS: member rejoined with the rotated code';
end;
$$;

reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

do $$
declare
  v_members int;
begin
  begin
    perform public.leave_class('88888888-8888-8888-8888-888888888888');
    raise exception 'FAIL: the owner left the class';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then
        raise;
      end if;
      if sqlerrm <> 'OWNER_CANNOT_LEAVE' then
        raise exception 'FAIL: unexpected error %', sqlerrm;
      end if;
  end;

  perform public.remove_class_member(
    '88888888-8888-8888-8888-888888888888',
    '22222222-2222-2222-2222-222222222222'
  );

  select count(*) into v_members from public.class_members
   where class_id = '88888888-8888-8888-8888-888888888888';
  if v_members <> 1 then
    raise exception 'FAIL: % members remain after removal', v_members;
  end if;

  raise notice 'PASS: owner removed the member and stayed in the class';
end;
$$;

reset role;

do $$
begin
  raise notice 'PASS: Phase 3 rules verified';
end;
$$;
