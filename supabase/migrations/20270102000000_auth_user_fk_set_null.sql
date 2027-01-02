-- Align auth.users foreign keys on public.assets and public.asset_move_requests
-- to ON DELETE SET NULL so deleting a staff auth account preserves historical records.

ALTER TABLE public.assets
  DROP CONSTRAINT IF EXISTS assets_disposal_requested_by_fkey,
  DROP CONSTRAINT IF EXISTS assets_disposal_approved_by_fkey,
  DROP CONSTRAINT IF EXISTS assets_disposed_by_fkey,
  ADD CONSTRAINT assets_disposal_requested_by_fkey
    FOREIGN KEY (disposal_requested_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT assets_disposal_approved_by_fkey
    FOREIGN KEY (disposal_approved_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT assets_disposed_by_fkey
    FOREIGN KEY (disposed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.asset_move_requests
  ALTER COLUMN requested_by DROP NOT NULL;

ALTER TABLE public.asset_move_requests
  DROP CONSTRAINT IF EXISTS asset_move_requests_requested_by_fkey,
  DROP CONSTRAINT IF EXISTS asset_move_requests_approved_by_fkey,
  DROP CONSTRAINT IF EXISTS asset_move_requests_rejected_by_fkey,
  DROP CONSTRAINT IF EXISTS asset_move_requests_moved_by_fkey,
  ADD CONSTRAINT asset_move_requests_requested_by_fkey
    FOREIGN KEY (requested_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT asset_move_requests_approved_by_fkey
    FOREIGN KEY (approved_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT asset_move_requests_rejected_by_fkey
    FOREIGN KEY (rejected_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT asset_move_requests_moved_by_fkey
    FOREIGN KEY (moved_by) REFERENCES auth.users(id) ON DELETE SET NULL;
