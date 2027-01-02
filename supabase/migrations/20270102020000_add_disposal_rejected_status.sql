ALTER TABLE public.assets
  DROP CONSTRAINT assets_status_check;

ALTER TABLE public.assets
  ADD CONSTRAINT assets_status_check
  CHECK (
    status = ANY (
      ARRAY[
        'Active'::text,
        'Safe'::text,
        'Under Maintenance'::text,
        'Disposal Requested'::text,
        'Disposal Approved'::text,
        'Disposal Rejected'::text,
        'Audit Requested'::text,
        'Broken'::text,
        'Lost'::text,
        'Disposed'::text
      ]
    )
  );