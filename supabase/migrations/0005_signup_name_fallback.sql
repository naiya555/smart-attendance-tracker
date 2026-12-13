-- =============================================================================
-- 0005 signup name fallback.
--
-- `profiles.full_name` rejects an empty name, but `handle_new_user()` used to
-- insert '' when the signup metadata carried no name. A signup from the app
-- always sends a name, so the bug stayed hidden; an API or APK signup without
-- one failed with a 500. The trigger now falls back to the email name part.
-- =============================================================================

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
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Student'
    )
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;
