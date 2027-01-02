-- Add school logo support with strict Headmaster-only DB and Storage enforcement.
-- Applies cleanly on top of the existing public.schools table and staff RLS helpers.

alter table public.schools
  add column if not exists logo_url text;

-- Returns true only when the authenticated caller is the Headmaster of target_school_id.
create or replace function public.is_school_headmaster(target_school_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.staff s
    where s.id = auth.uid()
      and lower(coalesce(s.role, '')) = 'headmaster'
      and s.school_id is not null
      and target_school_id is not null
      and btrim(target_school_id) <> ''
      and lower(s.school_id::text) = lower(btrim(target_school_id))
  );
$$;

revoke all on function public.is_school_headmaster(text) from public;
grant execute on function public.is_school_headmaster(text) to authenticated;

-- Allow privileged DB/service roles or the Headmaster of the same school to change logo_url.
-- All other updates to public.schools (sync_requested, last_qr_number, metadata edits) remain unaffected.
create or replace function public.guard_school_logo_update()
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
  if new.logo_url is distinct from old.logo_url then
    if session_user not in ('service_role', 'postgres', 'supabase_admin')
       and current_user not in ('service_role', 'postgres', 'supabase_admin')
       and jwt_role <> 'service_role'
       and not public.is_school_headmaster(old.school_id::text) then
      raise exception 'Only the Headmaster of this school may update logo_url'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists guard_school_logo_update on public.schools;
create trigger guard_school_logo_update
  before update on public.schools
  for each row
  execute function public.guard_school_logo_update();

-- Dedicated public storage bucket for school logos (PNG/JPG/WebP, max 2 MB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'school-logos',
  'school-logos',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS policies: public read; write/update/delete restricted to the school's Headmaster.
-- Object paths follow: {school_id}/logo-{timestamp}.{ext}
--
-- Manual Supabase Dashboard fallback (if SQL Editor rejects `create policy ... on storage.objects`
-- with `ERROR: 42501: must be owner of table objects`):
--   1. Storage -> Buckets -> Create bucket `school-logos`:
--      - Public bucket: ON
--      - File size limit: 2 MB (2097152 bytes)
--      - Allowed MIME types: image/png, image/jpeg, image/webp
--   2. Storage -> Policies -> `school-logos` -> New policy (for each of the 4 policies below):
--      a) `school_logos_public_read` (SELECT, target role: public)
--         USING: bucket_id = 'school-logos'
--      b) `school_logos_headmaster_insert` (INSERT, target role: authenticated)
--         WITH CHECK: bucket_id = 'school-logos' and public.is_school_headmaster((storage.foldername(name))[1])
--      c) `school_logos_headmaster_update` (UPDATE, target role: authenticated)
--         USING:      bucket_id = 'school-logos' and public.is_school_headmaster((storage.foldername(name))[1])
--         WITH CHECK: bucket_id = 'school-logos' and public.is_school_headmaster((storage.foldername(name))[1])
--      d) `school_logos_headmaster_delete` (DELETE, target role: authenticated)
--         USING: bucket_id = 'school-logos' and public.is_school_headmaster((storage.foldername(name))[1])
drop policy if exists "school_logos_public_read" on storage.objects;
create policy "school_logos_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'school-logos');

drop policy if exists "school_logos_headmaster_insert" on storage.objects;
create policy "school_logos_headmaster_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'school-logos'
    and public.is_school_headmaster((storage.foldername(name))[1])
  );

drop policy if exists "school_logos_headmaster_update" on storage.objects;
create policy "school_logos_headmaster_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'school-logos'
    and public.is_school_headmaster((storage.foldername(name))[1])
  )
  with check (
    bucket_id = 'school-logos'
    and public.is_school_headmaster((storage.foldername(name))[1])
  );

drop policy if exists "school_logos_headmaster_delete" on storage.objects;
create policy "school_logos_headmaster_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'school-logos'
    and public.is_school_headmaster((storage.foldername(name))[1])
  );
