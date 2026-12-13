-- =============================================================================
-- Local verification of Phase 4 (subjects) and migration 0005 (signup name).
-- Run after 20_verify_phase3.sql, which leaves user A with semesters
-- 33333333-3333-3333-3333-333333333333 and 99999999-9999-9999-9999-999999999999.
-- =============================================================================
\set ON_ERROR_STOP on

-- -----------------------------------------------------------------------------
-- The signup trigger keeps a name when one is sent
-- -----------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data)
values ('aaaaaaaa-0000-0000-0000-000000000001',
        'named.student@test.local',
        '{"full_name": "  Named Student  "}'::jsonb);

do $$
declare
  v_name text;
begin
  select full_name into v_name from public.profiles
   where id = 'aaaaaaaa-0000-0000-0000-000000000001';

  if v_name <> 'Named Student' then
    raise exception 'FAIL: profile name is %', coalesce(v_name, 'missing');
  end if;

  raise notice 'PASS: signup with a name trims and stores it';
end;
$$;

-- -----------------------------------------------------------------------------
-- A signup without a name no longer fails (migration 0005)
-- -----------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data)
values ('aaaaaaaa-0000-0000-0000-000000000002',
        'no.name@test.local',
        '{}'::jsonb);

do $$
declare
  v_name text;
begin
  select full_name into v_name from public.profiles
   where id = 'aaaaaaaa-0000-0000-0000-000000000002';

  if v_name is null or btrim(v_name) = '' then
    raise exception 'FAIL: profile name is empty after a signup without a name';
  end if;

  raise notice 'PASS: a signup without a name gets the email name part (%)', v_name;
end;
$$;

-- -----------------------------------------------------------------------------
-- Subjects: one code per semester, the same code in another semester is fine
-- -----------------------------------------------------------------------------
insert into public.subjects (id, user_id, semester_id, name, code)
values ('bbbbbbbb-0000-0000-0000-000000000001',
        '11111111-1111-1111-1111-111111111111',
        '33333333-3333-3333-3333-333333333333',
        'Data Structures', 'DS');

do $$
begin
  begin
    insert into public.subjects (user_id, semester_id, name, code)
    values ('11111111-1111-1111-1111-111111111111',
            '33333333-3333-3333-3333-333333333333',
            'Data Structures Lab', 'DS');
    raise exception 'FAIL: a duplicate code was accepted in the same semester';
  exception
    when unique_violation then
      raise notice 'PASS: duplicate subject code blocked in one semester';
  end;

  -- Migration 0006: a lower-case code is stored upper case, so it is a
  -- duplicate too. Without the trigger `ds` and `DS` could both exist.
  begin
    insert into public.subjects (user_id, semester_id, name, code)
    values ('11111111-1111-1111-1111-111111111111',
            '33333333-3333-3333-3333-333333333333',
            'Data Structures Lab', 'ds');
    raise exception 'FAIL: a lower-case duplicate was accepted';
  exception
    when unique_violation then
      raise notice 'PASS: codes are normalised before the unique check';
  end;

  if (select code from public.subjects
       where id = 'bbbbbbbb-0000-0000-0000-000000000001') <> 'DS' then
    raise exception 'FAIL: the stored code is not upper case';
  end if;
  raise notice 'PASS: the stored code is upper case';
end;
$$;

insert into public.subjects (user_id, semester_id, name, code)
values ('11111111-1111-1111-1111-111111111111',
        '99999999-9999-9999-9999-999999999999',
        'Data Structures', 'DS');

do $$
begin
  raise notice 'PASS: the same code is allowed in another semester';
end;
$$;

-- -----------------------------------------------------------------------------
-- Archive and restore
-- -----------------------------------------------------------------------------
do $$
declare
  v_archived timestamptz;
begin
  update public.subjects set archived_at = now()
   where id = 'bbbbbbbb-0000-0000-0000-000000000001'
   returning archived_at into v_archived;
  if v_archived is null then
    raise exception 'FAIL: archiving set no timestamp';
  end if;

  update public.subjects set archived_at = null
   where id = 'bbbbbbbb-0000-0000-0000-000000000001'
   returning archived_at into v_archived;
  if v_archived is not null then
    raise exception 'FAIL: restoring left a timestamp';
  end if;

  raise notice 'PASS: subject archive and restore round trip';
end;
$$;

-- -----------------------------------------------------------------------------
-- Subject colours and targets are checked by the database
-- -----------------------------------------------------------------------------
do $$
begin
  begin
    update public.subjects set color_hex = 'blue'
     where id = 'bbbbbbbb-0000-0000-0000-000000000001';
    raise exception 'FAIL: a bad colour was accepted';
  exception
    when check_violation then
      raise notice 'PASS: a bad colour is rejected';
  end;

  begin
    update public.subjects set custom_target_pct = 120
     where id = 'bbbbbbbb-0000-0000-0000-000000000001';
    raise exception 'FAIL: a target above 100 was accepted';
  exception
    when check_violation then
      raise notice 'PASS: a target above 100 is rejected';
  end;
end;
$$;

-- -----------------------------------------------------------------------------
-- RLS: another student reads no subject of this account
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';

do $$
declare
  v_rows int;
begin
  select count(*) into v_rows from public.subjects
   where semester_id = '33333333-3333-3333-3333-333333333333';

  if v_rows <> 0 then
    raise exception 'FAIL: B reads % subjects of A', v_rows;
  end if;

  raise notice 'PASS: subjects stay private to their owner';
end;
$$;

reset role;

do $$
begin
  raise notice 'PASS: Phase 4 rules verified';
end;
$$;
