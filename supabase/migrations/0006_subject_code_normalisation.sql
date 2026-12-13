-- =============================================================================
-- 0006 subject code normalisation.
--
-- The unique key on (user_id, semester_id, code) compares exactly, so `DS` and
-- `ds` could both exist and the class timetable would then match two subjects.
-- The trigger stores every code upper case, which makes the unique key the only
-- duplicate check needed, whatever client writes the row.
-- =============================================================================

create or replace function public.normalise_subject_row()
returns trigger
language plpgsql
as $$
begin
  new.code := upper(btrim(new.code));
  new.name := btrim(new.name);
  new.color_hex := upper(new.color_hex);
  return new;
end;
$$;

drop trigger if exists trg_subjects_normalise on public.subjects;
create trigger trg_subjects_normalise
before insert or update on public.subjects
for each row execute function public.normalise_subject_row();
