-- Already applied to the live database on 26 December 2026.
-- These demo rules let anyone read or change staff and assets without signing in, and let staff change their own role.
-- The role-based rules on both tables stay.
drop policy if exists "Enable read/write access for all users" on public.assets;
drop policy if exists "Enable read access for all users" on public.staff;
drop policy if exists "Enable update access for all" on public.staff;
drop policy if exists "Enable delete for all users during demo" on public.staff;
drop policy if exists "staff can update own record" on public.staff;
