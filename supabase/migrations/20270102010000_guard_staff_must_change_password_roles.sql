create or replace function public.guard_staff_must_change_password()
returns trigger
language plpgsql
as $function$
declare
  jwt_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    auth.role(),
    ''
  );
begin
  if new.must_change_password is distinct from old.must_change_password then
    if session_user not in ('service_role', 'postgres', 'supabase_admin')
       and current_user not in ('service_role', 'postgres', 'supabase_admin')
       and jwt_role <> 'service_role' then
      raise exception 'Only service_role may modify must_change_password'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;