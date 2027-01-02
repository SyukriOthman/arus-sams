import { supabase } from "../supabaseClient.js";

/**
 * Non-blocking Telegram notification wrapper for disposal workflow transitions.
 * Never throws so a Telegram failure, unlinked chat, or undeployed Edge Function
 * cannot block or roll back the primary database update.
 */
export async function notifyDisposalEvent(
  { event, assetId, decision = "", note = "" },
  client = supabase,
) {
  if (!event || !assetId) {
    return { ok: false, skipped: true };
  }

  try {
    const body = {
      event,
      asset_id: assetId,
    };
    const trimmedDecision = String(decision || "").trim();
    const trimmedNote = String(note || "").trim();
    if (trimmedDecision) body.decision = trimmedDecision;
    if (trimmedNote) body.note = trimmedNote;

    const { data, error } = await client.functions.invoke(
      "notify-disposal-event",
      { body },
    );

    if (error) {
      return { ok: false, skipped: true, error: error.message || String(error) };
    }

    return { ok: true, data };
  } catch (err) {
    return { ok: false, skipped: true, error: err?.message || String(err) };
  }
}
