-- =============================================================================
-- Local verification of migrations 0001-0003 against a real PostgreSQL server.
-- Run after 00_stubs.sql and the three migrations. Any failed check raises an
-- exception, so psql exits non-zero.
-- =============================================================================
\set ON_ERROR_STOP on

-- -----------------------------------------------------------------------------
-- Fixtures: two real auth users. The trigger must create profile + settings.
-- -----------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', 'a@example.com', '{"full_name":"Aarav"}'::jsonb),
  ('22222222-2222-2222-2222-222222222222', 'b@example.com', '{"full_name":"Bhavna"}'::jsonb);

do $$
begin
  if (select count(*) from public.profiles) <> 2 then
    raise exception 'FAIL: handle_new_user did not create 2 profiles';
  end if;
  if (select count(*) from public.user_settings) <> 2 then
    raise exception 'FAIL: handle_new_user did not create 2 settings rows';
  end if;
  if (select full_name from public.profiles
       where id = '11111111-1111-1111-1111-111111111111') <> 'Aarav' then
    raise exception 'FAIL: full_name was not read from metadata';
  end if;
  raise notice 'PASS: profile and settings bootstrap';
end;
$$;

-- -----------------------------------------------------------------------------
-- Semesters, subjects, slots
-- -----------------------------------------------------------------------------
insert into public.semesters (id, user_id, name, academic_year, start_date, end_date)
values
  ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111',
   'Semester 5', '2026-27', '2026-07-01', '2026-12-15'),
  ('44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222',
   'Semester 5', '2026-27', '2026-07-01', '2026-12-15');

update public.profiles
   set current_semester_id = '33333333-3333-3333-3333-333333333333'
 where id = '11111111-1111-1111-1111-111111111111';

insert into public.subjects (id, user_id, semester_id, name, code, color_hex)
values (
  '55555555-5555-5555-5555-555555555555',
  '11111111-1111-1111-1111-111111111111',
  '33333333-3333-3333-3333-333333333333',
  'Database Systems', 'DBMS', '#2563EB'
);

-- Monday 09:00-10:00 (day_of_week = 1)
insert into public.timetables
  (id, user_id, semester_id, subject_id, subject_name_snapshot, subject_code_snapshot,
   day_of_week, start_time, end_time, classroom)
values (
  '66666666-6666-6666-6666-666666666666',
  '11111111-1111-1111-1111-111111111111',
  '33333333-3333-3333-3333-333333333333',
  '55555555-5555-5555-5555-555555555555',
  'Database Systems', 'DBMS', 1, '09:00', '10:00', 'Lab 2'
);

-- -----------------------------------------------------------------------------
-- Check the generated slot_range value and its bounds
-- -----------------------------------------------------------------------------
do $$
declare
  v_range tsrange;
begin
  select slot_range into v_range
  from public.timetables where id = '66666666-6666-6666-6666-666666666666';

  if v_range is null then
    raise exception 'FAIL: slot_range is null';
  end if;

  if v_range <> tsrange('2000-01-04 09:00', '2000-01-04 10:00', '[)') then
    raise exception 'FAIL: slot_range is % (expected 2000-01-04 09:00..10:00)', v_range;
  end if;

  if not lower_inc(v_range) or upper_inc(v_range) then
    raise exception 'FAIL: slot_range bounds must be [)';
  end if;

  raise notice 'PASS: generated slot_range = %', v_range;
end;
$$;

-- -----------------------------------------------------------------------------
-- Overlapping personal slot must be rejected
-- -----------------------------------------------------------------------------
do $$
begin
  begin
    insert into public.timetables
      (user_id, semester_id, subject_id, subject_name_snapshot, subject_code_snapshot,
       day_of_week, start_time, end_time)
    values (
      '11111111-1111-1111-1111-111111111111',
      '33333333-3333-3333-3333-333333333333',
      '55555555-5555-5555-5555-555555555555',
      'Database Systems', 'DBMS', 1, '09:30', '10:30'
    );
    raise exception 'FAIL: overlapping personal slot was accepted';
  exception
    when exclusion_violation then
      raise notice 'PASS: overlapping personal slot rejected';
  end;
end;
$$;

-- -----------------------------------------------------------------------------
-- Back-to-back slot (10:00-11:00) must be accepted because ranges are [)
-- -----------------------------------------------------------------------------
insert into public.timetables
  (id, user_id, semester_id, subject_id, subject_name_snapshot, subject_code_snapshot,
   day_of_week, start_time, end_time)
values (
  '77777777-7777-7777-7777-777777777777',
  '11111111-1111-1111-1111-111111111111',
  '33333333-3333-3333-3333-333333333333',
  '55555555-5555-5555-5555-555555555555',
  'Database Systems', 'DBMS', 1, '10:00', '11:00'
);
do $$
begin
  raise notice 'PASS: back-to-back slot accepted';
end;
$$;

-- -----------------------------------------------------------------------------
-- Shared templates stay outside the personal-overlap constraint
-- -----------------------------------------------------------------------------
insert into public.classes (id, name, college_name, department, division, semester_label,
                            invite_code, created_by)
values (
  '88888888-8888-8888-8888-888888888888', 'TE Comp A', 'Demo College', 'Computer', 'A',
  'Semester 5', 'ABC23456', '11111111-1111-1111-1111-111111111111'
);

insert into public.timetables
  (user_id, semester_id, class_id, subject_id, subject_name_snapshot, subject_code_snapshot,
   day_of_week, start_time, end_time, is_shared_template)
values (
  '11111111-1111-1111-1111-111111111111',
  '33333333-3333-3333-3333-333333333333',
  '88888888-8888-8888-8888-888888888888',
  '55555555-5555-5555-5555-555555555555',
  'Database Systems', 'DBMS', 1, '09:15', '09:45', true
);
do $$
begin
  raise notice 'PASS: shared template may overlap a personal slot';
end;
$$;

-- -----------------------------------------------------------------------------
-- ensure_lectures as user A: materialise, then call again (idempotent)
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

do $$
declare
  v_first int;
  v_second int;
  v_count int;
begin
  v_first := public.ensure_lectures('33333333-3333-3333-3333-333333333333',
                                    '2026-07-06', '2026-07-12');
  if v_first <> 2 then
    raise exception 'FAIL: first ensure_lectures inserted % rows (expected 2)', v_first;
  end if;

  v_second := public.ensure_lectures('33333333-3333-3333-3333-333333333333',
                                     '2026-07-06', '2026-07-12');
  if v_second <> 0 then
    raise exception 'FAIL: second ensure_lectures inserted % rows (expected 0)', v_second;
  end if;

  select count(*) into v_count
  from public.lectures
  where lecture_date between '2026-07-06' and '2026-07-12';
  if v_count <> 2 then
    raise exception 'FAIL: % lectures exist (expected 2)', v_count;
  end if;

  raise notice 'PASS: ensure_lectures is idempotent';
end;
$$;

-- -----------------------------------------------------------------------------
-- Owner can mark and edit attendance (insert + update)
-- -----------------------------------------------------------------------------
do $$
declare
  v_lecture uuid;
begin
  select id into v_lecture
  from public.lectures
  where lecture_date = '2026-07-06'
  order by start_time
  limit 1;

  insert into public.attendance (user_id, lecture_id, status)
  values ('11111111-1111-1111-1111-111111111111', v_lecture, 'present');

  update public.attendance
     set status = 'absent', remarks = 'changed my mind'
   where lecture_id = v_lecture;

  raise notice 'PASS: owner wrote and edited one attendance row';
end;
$$;

-- -----------------------------------------------------------------------------
-- Audit trail: insert then update leaves two rows
-- -----------------------------------------------------------------------------
do $$
declare
  v_actions text[];
  v_count int;
begin
  select count(*), array_agg(action order by changed_at)
    into v_count, v_actions
  from public.attendance_audit_logs
  where user_id = '11111111-1111-1111-1111-111111111111';

  if v_count <> 2 then
    raise exception 'FAIL: % audit rows (expected 2), actions %', v_count, v_actions;
  end if;
  if v_actions[1] <> 'insert' or v_actions[2] <> 'update' then
    raise exception 'FAIL: audit actions are %', v_actions;
  end if;

  raise notice 'PASS: audit recorded %', v_actions;
end;
$$;

-- -----------------------------------------------------------------------------
-- User B cannot read A's attendance or audit rows
-- -----------------------------------------------------------------------------
reset role;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';

do $$
declare
  v_attendance int;
  v_audit int;
begin
  select count(*) into v_attendance from public.attendance;
  select count(*) into v_audit from public.attendance_audit_logs;

  if v_attendance <> 0 or v_audit <> 0 then
    raise exception 'FAIL: B saw % attendance rows and % audit rows',
      v_attendance, v_audit;
  end if;

  raise notice 'PASS: attendance and audit are owner-only';
end;
$$;

-- -----------------------------------------------------------------------------
-- User B cannot insert attendance for A's lecture.
-- The lecture id comes from A's data, read before switching role.
-- -----------------------------------------------------------------------------
reset role;
create temp table _test_a_lecture as
  select id from public.lectures order by lecture_date, start_time limit 1;
grant select on _test_a_lecture to authenticated;

set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';

do $$
declare
  v_lecture uuid;
begin
  select id into v_lecture from _test_a_lecture;

  begin
    insert into public.attendance (user_id, lecture_id, status)
    values ('22222222-2222-2222-2222-222222222222', v_lecture, 'present');
    raise exception 'FAIL: B inserted attendance for another owner''s lecture';
  exception
    when foreign_key_violation then
      raise notice 'PASS: cross-owner attendance rejected by the composite FK';
    when others then
      if sqlerrm like 'FAIL:%' then
        raise;
      end if;
      raise notice 'PASS: cross-owner attendance rejected (%)', sqlerrm;
  end;
end;
$$;

-- -----------------------------------------------------------------------------
-- Join RPC: role is always 'member'; a wrong code fails cleanly
-- -----------------------------------------------------------------------------
do $$
declare
  v_role text;
begin
  perform public.join_class_by_code('abc23456');

  select role into v_role
  from public.class_members
  where class_id = '88888888-8888-8888-8888-888888888888'
    and user_id = '22222222-2222-2222-2222-222222222222';

  if v_role <> 'member' then
    raise exception 'FAIL: joined with role %', v_role;
  end if;

  raise notice 'PASS: join_class_by_code forces the member role';
end;
$$;

do $$
begin
  begin
    perform public.join_class_by_code('WRONG999');
    raise exception 'FAIL: bad invite code accepted';
  exception
    when others then
      if sqlerrm like 'FAIL:%' then
        raise;
      end if;
      if sqlerrm <> 'INVALID_INVITE_CODE' then
        raise exception 'FAIL: unexpected error %', sqlerrm;
      end if;
      raise notice 'PASS: invalid invite code rejected';
  end;
end;
$$;

-- -----------------------------------------------------------------------------
-- A plain member cannot edit the shared class timetable
-- -----------------------------------------------------------------------------
do $$
declare
  v_count int;
begin
  update public.timetables
     set classroom = 'Hacked'
   where class_id = '88888888-8888-8888-8888-888888888888';

  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL: member updated % shared template rows', v_count;
  end if;

  raise notice 'PASS: member cannot edit shared class rows';
end;
$$;

reset role;

-- -----------------------------------------------------------------------------
-- Report the object counts for the record
-- -----------------------------------------------------------------------------
do $$
declare
  v_tables int;
  v_policies int;
begin
  select count(*) into v_tables
  from information_schema.tables
  where table_schema = 'public';

  select count(*) into v_policies
  from pg_policies where schemaname in ('public', 'storage');

  raise notice 'public tables: %, policies: %', v_tables, v_policies;
end;
$$;
