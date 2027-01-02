-- Store optional Telegram @username for read-only display in My Personal Profile.
-- public.staff_telegram remains strictly service-role-only (no browser RLS policies added).
-- telegram_chat_id remains the sole delivery key for Telegram Bot API messages.

ALTER TABLE public.staff_telegram
  ADD COLUMN IF NOT EXISTS telegram_username text;

DROP FUNCTION IF EXISTS public.get_my_telegram_onboarding_status();

CREATE OR REPLACE FUNCTION public.get_my_telegram_onboarding_status()
RETURNS TABLE (
  telegram_linked boolean,
  telegram_link_token text,
  otp_sent_at timestamptz,
  alert_opt_in boolean,
  telegram_username text,
  telegram_chat_id_masked text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (st.telegram_chat_id IS NOT NULL) AS telegram_linked,
    st.telegram_link_token,
    st.otp_sent_at,
    st.alert_opt_in,
    st.telegram_username,
    CASE
      WHEN st.telegram_chat_id IS NULL THEN NULL
      WHEN length(st.telegram_chat_id) <= 4 THEN repeat('•', length(st.telegram_chat_id))
      ELSE '••••' || right(st.telegram_chat_id, 4)
    END AS telegram_chat_id_masked
  FROM public.staff_telegram st
  WHERE st.staff_id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_my_telegram_onboarding_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_telegram_onboarding_status() TO authenticated;
