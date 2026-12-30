-- Only an Asset Teacher or the Headmaster can send a move request. A Standard Teacher asks the Asset Teacher in person.
-- Same rule as before, without 'standard_teacher'.
alter policy "staff_insert_pending_move_request" on public.asset_move_requests
with check (
  status = 'pending'
  and requested_by = auth.uid()
  and approved_by is null
  and rejected_by is null
  and moved_by is null
  and public.get_staff_role(school_id) = any (array['asset_teacher', 'headmaster'])
);
