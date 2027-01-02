// Shared Telegram inline-keyboard, webhook-secret, and broadcast/dismiss execution helpers
// for dispatch-flood-alert and telegram-webhook.
// Test: node --experimental-strip-types --test supabase/functions/_shared/floodAlertActions.test.ts

import { floodAlertDispatchError } from "./staffAccess.ts";
import {
  formatMalaysiaTimestamp,
  loadNotificationTemplate,
  renderNotificationTemplate,
} from "./notificationTemplate.ts";

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_CALLBACK_DATA_BYTES = 64;
export const ACTIVE_FLOOD_WINDOW_HOURS = 12;

const UTF8_ENCODER = new TextEncoder();

export type EscalationHistoryRow = {
  id?: string | null;
  tier: string | null;
  status: string | null;
  verified_by?: string | null;
  created_at?: string | null;
  verified_at?: string | null;
};

export type EscalationDecision = {
  requiresVerification: boolean;
  reason:
    | "alert_informational"
    | "warning_requires_verification"
    | "danger_carried_from_confirmed_warning"
    | "danger_requires_verification";
  carriedVerifiedBy?: string | null;
};

/**
 * Evaluates 3-tier verification escalation rules for a school + station:
 * - alert: informational only (no verification, no inline buttons)
 * - warning: requires verification (pending_verification + inline buttons)
 * - danger: auto-broadcasts only if a warning was already confirmed (broadcast)
 *   and not subsequently dismissed/cleared within the active flood window.
 */
export function evaluateEscalationPolicy(
  tier: string,
  recentHistory: EscalationHistoryRow[],
  options: {
    currentAlertId?: string | null;
    nowMs?: number;
    windowHours?: number;
  } = {}
): EscalationDecision {
  const normalizedTier = String(tier ?? "").toLowerCase().trim();

  if (normalizedTier === "alert") {
    return { requiresVerification: false, reason: "alert_informational" };
  }

  if (normalizedTier === "warning") {
    return {
      requiresVerification: true,
      reason: "warning_requires_verification",
    };
  }

  if (normalizedTier !== "danger") {
    return {
      requiresVerification: true,
      reason: "danger_requires_verification",
    };
  }

  const nowMs = options.nowMs ?? Date.now();
  const windowHours = options.windowHours ?? ACTIVE_FLOOD_WINDOW_HOURS;
  const cutoffMs = nowMs - windowHours * 60 * 60 * 1000;

  const relevant = (recentHistory ?? [])
    .filter((row) => {
      if (!row) return false;
      if (options.currentAlertId && row.id === options.currentAlertId) {
        return false;
      }
      if (!row.created_at) return true;
      const ms = new Date(row.created_at).getTime();
      return Number.isNaN(ms) ? false : ms >= cutoffMs;
    })
    .sort((a, b) => {
      const aMs = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bMs = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bMs - aMs;
    });

  for (const row of relevant) {
    const rowTier = String(row.tier ?? "").toLowerCase().trim();
    const rowStatus = String(row.status ?? "").toLowerCase().trim();

    if (
      rowStatus === "dismissed" ||
      rowStatus === "cleared" ||
      rowStatus === "resolved" ||
      rowTier === "normal"
    ) {
      return {
        requiresVerification: true,
        reason: "danger_requires_verification",
      };
    }

    if (rowTier === "warning" && rowStatus === "broadcast") {
      return {
        requiresVerification: false,
        reason: "danger_carried_from_confirmed_warning",
        carriedVerifiedBy: row.verified_by ?? null,
      };
    }
  }

  return {
    requiresVerification: true,
    reason: "danger_requires_verification",
  };
}

/** Loads recent flood_alerts history for (school_id, station_id) and evaluates escalation policy. */
export async function resolveAlertEscalation(
  supabaseAdmin: any,
  params: {
    schoolId: string;
    stationId?: string | null;
    tier: string;
    currentAlertId?: string | null;
    windowHours?: number;
  }
): Promise<EscalationDecision> {
  const normalizedTier = String(params.tier ?? "").toLowerCase().trim();
  if (normalizedTier === "alert" || normalizedTier === "warning") {
    return evaluateEscalationPolicy(normalizedTier, []);
  }

  if (!params.stationId) {
    return {
      requiresVerification: true,
      reason: "danger_requires_verification",
    };
  }

  const windowHours = params.windowHours ?? ACTIVE_FLOOD_WINDOW_HOURS;
  const cutoffIso = new Date(
    Date.now() - windowHours * 60 * 60 * 1000
  ).toISOString();

  try {
    const { data, error } = await supabaseAdmin
      .from("flood_alerts")
      .select("id, tier, status, verified_by, created_at, verified_at")
      .eq("school_id", params.schoolId)
      .eq("station_id", params.stationId)
      .gte("created_at", cutoffIso)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error || !Array.isArray(data)) {
      return {
        requiresVerification: true,
        reason: "danger_requires_verification",
      };
    }

    return evaluateEscalationPolicy(normalizedTier, data, {
      currentAlertId: params.currentAlertId,
      windowHours,
    });
  } catch {
    return {
      requiresVerification: true,
      reason: "danger_requires_verification",
    };
  }
}

/** Simulated alerts always require explicit Headmaster or Asset Teacher verification before broadcast or evacuation task generation. */
export function resolveSimulatedAlertPolicy(): {
  status: "pending_verification";
  requiresVerification: true;
  autoBroadcast: false;
  reason: "simulation_requires_verification";
} {
  return {
    status: "pending_verification",
    requiresVerification: true,
    autoBroadcast: false,
    reason: "simulation_requires_verification",
  };
}

export type TelegramInlineKeyboardMarkup = {
  inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
};

export type FloodAlertRow = {
  id: string;
  school_id: string;
  status: string;
  tier: string;
  station_id?: string | null;
  station_name: string;
  water_level_m: number | string;
  threshold_m: number | string;
  message: string | null;
  created_at?: string | null;
};

export type FloodAlertCaller = {
  id: string;
  role: string | null;
  school_id: string | null;
  full_name?: string | null;
};

export function constantTimeEqual(a: string, b: string): boolean {
  const ab = UTF8_ENCODER.encode(a);
  const bb = UTF8_ENCODER.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

/** Constant-time validation of Telegram's X-Telegram-Bot-Api-Secret-Token header. */
export function isValidWebhookSecret(
  headerValue: string | null | undefined,
  expectedSecret: string | null | undefined
): boolean {
  if (!headerValue || !expectedSecret) return false;
  return constantTimeEqual(headerValue, expectedSecret);
}

/** Builds inline Confirm & Broadcast / Dismiss buttons for headmaster verification pings. */
export function buildHeadmasterVerificationKeyboard(
  alertId: string
): TelegramInlineKeyboardMarkup {
  const broadcastData = `fa:b:${alertId}`;
  const dismissData = `fa:d:${alertId}`;

  if (
    UTF8_ENCODER.encode(broadcastData).length > MAX_CALLBACK_DATA_BYTES ||
    UTF8_ENCODER.encode(dismissData).length > MAX_CALLBACK_DATA_BYTES
  ) {
    throw new Error("Telegram callback_data exceeds 64 bytes.");
  }

  return {
    inline_keyboard: [
      [
        { text: "✅ Confirm & Broadcast", callback_data: broadcastData },
        { text: "❌ Dismiss", callback_data: dismissData },
      ],
    ],
  };
}

/** Parses fa:b:<uuid> or fa:d:<uuid> callback_data, rejecting invalid or oversized payloads. */
export function parseFloodAlertCallbackData(
  data: unknown
): { action: "broadcast" | "dismiss"; alertId: string } | null {
  if (typeof data !== "string") return null;
  if (UTF8_ENCODER.encode(data).length > MAX_CALLBACK_DATA_BYTES) return null;

  let action: "broadcast" | "dismiss" | null = null;
  let alertId = "";

  if (data.startsWith("fa:b:")) {
    action = "broadcast";
    alertId = data.slice(5);
  } else if (data.startsWith("fa:d:")) {
    action = "dismiss";
    alertId = data.slice(5);
  } else {
    return null;
  }

  if (!UUID_REGEX.test(alertId)) return null;
  return { action, alertId };
}

export type CallbackGuardResult =
  | { ok: true }
  | { ok: false; reason: "not_found"; toast: string }
  | { ok: false; reason: "unauthorized"; toast: string }
  | { ok: false; reason: "already_handled"; toast: string; status: string };

/** Guards callback_query actions against missing alerts, unauthorized callers, and stale statuses. */
export function evaluateCallbackGuard(
  caller: FloodAlertCaller | null,
  alert: { school_id: string; status: string } | null
): CallbackGuardResult {
  if (!alert) {
    return { ok: false, reason: "not_found", toast: "Alert not found." };
  }

  if (!caller || floodAlertDispatchError(caller, alert.school_id)) {
    return {
      ok: false,
      reason: "unauthorized",
      toast: "Unauthorized to verify this alert.",
    };
  }

  if (alert.status !== "pending_verification") {
    return {
      ok: false,
      reason: "already_handled",
      toast: "Already handled",
      status: alert.status,
    };
  }

  return { ok: true };
}

/** Sends a Markdown-formatted Telegram message with optional inline keyboard markup. */
export async function sendTelegramMarkdown(
  botToken: string,
  chatId: string,
  text: string,
  replyMarkup?: TelegramInlineKeyboardMarkup
): Promise<{ status: "sent" | "failed"; errorMessage: string | null }> {
  try {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: "Markdown",
    };
    if (replyMarkup) {
      payload.reply_markup = replyMarkup;
    }

    const tgRes = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );

    if (!tgRes.ok) {
      const tgBody = await tgRes.text().catch(() => "");
      return {
        status: "failed",
        errorMessage: tgBody || `Telegram HTTP ${tgRes.status}`,
      };
    }

    return { status: "sent", errorMessage: null };
  } catch (sendErr: any) {
    return {
      status: "failed",
      errorMessage: sendErr?.message || "Telegram request failed",
    };
  }
}

/** Answers a Telegram callback_query so the loading spinner clears immediately. */
export async function answerTelegramCallbackQuery(
  botToken: string,
  callbackQueryId: string,
  text?: string,
  showAlert = false
): Promise<void> {
  if (!botToken || !callbackQueryId) return;
  try {
    const payload: Record<string, unknown> = {
      callback_query_id: callbackQueryId,
      show_alert: showAlert,
    };
    if (text) payload.text = text;

    await fetch(
      `https://api.telegram.org/bot${botToken}/answerCallbackQuery`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
  } catch {
    // Best-effort spinner dismissal
  }
}

/** Edits a Telegram message text and removes inline keyboard (falling back to editMessageReplyMarkup). */
export async function editTelegramMessage(
  botToken: string,
  chatId: string,
  messageId: number,
  text?: string,
  replyMarkup: TelegramInlineKeyboardMarkup = { inline_keyboard: [] }
): Promise<void> {
  if (!botToken || !chatId || !messageId) return;

  if (text) {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/editMessageText`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            message_id: messageId,
            text,
            reply_markup: replyMarkup,
          }),
        }
      );
      if (res.ok) return;
    } catch {
      // Fall through to editMessageReplyMarkup below
    }
  }

  try {
    await fetch(
      `https://api.telegram.org/bot${botToken}/editMessageReplyMarkup`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          reply_markup: replyMarkup,
        }),
      }
    );
  } catch {
    // Best-effort button cleanup
  }
}

/** Pings school headmasters on Telegram with Confirm & Broadcast / Dismiss inline buttons. */
export async function notifyHeadmastersForPendingAlert(
  supabaseAdmin: any,
  botToken: string,
  alert: FloodAlertRow
): Promise<{ notifiedCount: number; failedCount: number }> {
  const [{ data: schoolRow }, { data: headmasters, error: hmError }, template] =
    await Promise.all([
      supabaseAdmin
        .from("schools")
        .select("school_name")
        .eq("school_id", alert.school_id)
        .maybeSingle(),
      supabaseAdmin
        .from("staff")
        .select("id, full_name")
        .eq("school_id", alert.school_id)
        .in("role", ["headmaster", "asset_teacher"]),
      loadNotificationTemplate(supabaseAdmin, ["flood_pending_headmaster"]),
    ]);

  if (hmError) throw hmError;
  const hmIds = (headmasters ?? []).map((hm: any) => hm.id).filter(Boolean);
  if (hmIds.length === 0) {
    return { notifiedCount: 0, failedCount: 0 };
  }

  const { data: hmTelegramRows, error: tgError } = await supabaseAdmin
    .from("staff_telegram")
    .select("staff_id, telegram_chat_id")
    .in("staff_id", hmIds)
    .not("telegram_chat_id", "is", null);

  if (tgError) throw tgError;

  const text = renderNotificationTemplate(template.message_body, {
    tier: String(alert.tier ?? "alert"),
    schoolName: schoolRow?.school_name ?? "",
    stationName: alert.station_name,
    waterLevel: alert.water_level_m,
    threshold: alert.threshold_m,
    message: alert.message,
    note: "",
    createdAt: formatMalaysiaTimestamp(alert.created_at),
  });

  const keyboard = buildHeadmasterVerificationKeyboard(alert.id);

  let notifiedCount = 0;
  let failedCount = 0;

  for (const hm of hmTelegramRows ?? []) {
    const result = await sendTelegramMarkdown(
      botToken,
      hm.telegram_chat_id,
      text,
      keyboard
    );
    if (result.status === "sent") {
      notifiedCount += 1;
    } else {
      failedCount += 1;
    }
  }

  return { notifiedCount, failedCount };
}

export type EvacuationPlanHookResult = {
  eligible: boolean;
  triggered: boolean;
  already_active: boolean;
  order_count: number;
  error: string | null;
};

/** Only verified warning and danger broadcasts trigger automatic evacuation list generation. */
export function shouldTriggerEvacuationPlan(
  tier: string | null | undefined
): boolean {
  const normalized = String(tier ?? "").toLowerCase().trim();
  return normalized === "warning" || normalized === "danger";
}

/**
 * Idempotent hook that calls generate_evacuation_plan(p_school_id) only when a verified
 * warning/danger broadcast occurs and no active evacuation wave (pending / in_progress)
 * already exists for the school.
 */
export async function ensureEvacuationPlanForAlert(
  supabaseAdmin: any,
  alert: Pick<FloodAlertRow, "id" | "school_id" | "tier">
): Promise<EvacuationPlanHookResult> {
  if (!shouldTriggerEvacuationPlan(alert.tier)) {
    return {
      eligible: false,
      triggered: false,
      already_active: false,
      order_count: 0,
      error: null,
    };
  }

  try {
    const { count, error: countError } = await supabaseAdmin
      .from("evacuation_orders")
      .select("order_id", { count: "exact", head: true })
      .eq("school_id", alert.school_id)
      .in("status", ["pending", "in_progress"]);

    if (countError) {
      return {
        eligible: true,
        triggered: false,
        already_active: false,
        order_count: 0,
        error: countError.message || "Failed to check existing evacuation orders.",
      };
    }

    const activeCount = count ?? 0;
    if (activeCount > 0) {
      return {
        eligible: true,
        triggered: false,
        already_active: true,
        order_count: activeCount,
        error: null,
      };
    }

    const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc(
      "generate_evacuation_plan",
      { p_school_id: alert.school_id }
    );

    if (rpcError) {
      return {
        eligible: true,
        triggered: false,
        already_active: false,
        order_count: 0,
        error: rpcError.message || "Failed to generate evacuation plan.",
      };
    }

    let orderCount = Array.isArray(rpcData) ? rpcData.length : 0;
    if (!Array.isArray(rpcData)) {
      const { count: newCount } = await supabaseAdmin
        .from("evacuation_orders")
        .select("order_id", { count: "exact", head: true })
        .eq("school_id", alert.school_id)
        .in("status", ["pending", "in_progress"]);
      orderCount = newCount ?? 0;
    }

    return {
      eligible: true,
      triggered: true,
      already_active: false,
      order_count: orderCount,
      error: null,
    };
  } catch (err: any) {
    return {
      eligible: true,
      triggered: false,
      already_active: false,
      order_count: 0,
      error: err?.message || "Failed to generate evacuation plan.",
    };
  }
}

/**
 * Renders and broadcasts an alert to opted-in staff without inline verification buttons,
 * logging one row per recipient into public.alert_deliveries, and idempotently ensuring
 * an active evacuation plan exists for verified warning/danger alerts.
 */
export async function broadcastAlertToOptedInStaff(params: {
  supabaseAdmin: any;
  botToken: string;
  alert: FloodAlertRow;
  note?: string;
}): Promise<{
  sent_count: number;
  failed_count: number;
  evacuation_plan: EvacuationPlanHookResult;
}> {
  const { supabaseAdmin, botToken, alert, note } = params;
  const normalizedTier = String(alert.tier ?? "alert").toLowerCase().trim();

  const [{ data: schoolRow }, { data: staffRows, error: staffError }, template] =
    await Promise.all([
      supabaseAdmin
        .from("schools")
        .select("school_name")
        .eq("school_id", alert.school_id)
        .maybeSingle(),
      supabaseAdmin
        .from("staff")
        .select("id, full_name")
        .eq("school_id", alert.school_id),
      loadNotificationTemplate(supabaseAdmin, [
        `flood_${normalizedTier}`,
        normalizedTier,
      ]),
    ]);

  if (staffError) throw staffError;
  const staffIds = (staffRows ?? []).map((row: any) => row.id).filter(Boolean);
  let recipients: Array<{ staff_id: string; telegram_chat_id: string }> = [];
  if (staffIds.length > 0) {
    const { data: tgRows, error: recipientsError } = await supabaseAdmin
      .from("staff_telegram")
      .select("staff_id, telegram_chat_id")
      .in("staff_id", staffIds)
      .eq("alert_opt_in", true)
      .not("telegram_chat_id", "is", null);

    if (recipientsError) throw recipientsError;
    recipients = tgRows ?? [];
  }

  const text = renderNotificationTemplate(template.message_body, {
    tier: normalizedTier,
    schoolName: schoolRow?.school_name ?? "",
    stationName: alert.station_name,
    waterLevel: alert.water_level_m,
    threshold: alert.threshold_m,
    message: alert.message,
    note: typeof note === "string" ? note.trim() : "",
    createdAt: formatMalaysiaTimestamp(alert.created_at),
  });

  let sentCount = 0;
  let failedCount = 0;

  for (const recipient of recipients) {
    // Teacher broadcast messages deliberately omit inline verification buttons.
    const { status: deliveryStatus, errorMessage } = await sendTelegramMarkdown(
      botToken,
      recipient.telegram_chat_id,
      text
    );

    if (deliveryStatus === "sent") {
      sentCount += 1;
    } else {
      failedCount += 1;
    }

    try {
      const { error: insertErr } = await supabaseAdmin
        .from("alert_deliveries")
        .insert({
          alert_id: alert.id,
          staff_id: recipient.staff_id,
          telegram_chat_id: recipient.telegram_chat_id,
          status: deliveryStatus,
          error_message: errorMessage,
        });

      if (
        insertErr &&
        (insertErr.code === "42703" || insertErr.code === "PGRST204")
      ) {
        await supabaseAdmin.from("alert_deliveries").insert({
          alert_id: alert.id,
          staff_id: recipient.staff_id,
          status: deliveryStatus,
          error_message: errorMessage,
        });
      }
    } catch {
      // Never abort the broadcast loop on delivery-log write failure
    }
  }

  const evacuation_plan = await ensureEvacuationPlanForAlert(
    supabaseAdmin,
    alert
  );

  return { sent_count: sentCount, failed_count: failedCount, evacuation_plan };
}

export type ExecuteFloodAlertResult =
  | { ok: true; status: "dismissed" }
  | {
      ok: true;
      status: "broadcast";
      sent_count: number;
      failed_count: number;
      evacuation_plan: EvacuationPlanHookResult;
    }
  | { ok: false; status: 409 | 500; alreadyHandled?: boolean; error: string };

/**
 * Executes a verified broadcast or dismiss action atomically against pending_verification.
 * Broadcast messages never include inline verification buttons.
 */
export async function executeFloodAlertAction(params: {
  supabaseAdmin: any;
  botToken: string;
  alert: FloodAlertRow;
  caller: FloodAlertCaller | null;
  verifiedBy?: string | null;
  action: "broadcast" | "dismiss";
  note?: string;
  onClaimed?: () => Promise<void> | void;
}): Promise<ExecuteFloodAlertResult> {
  const {
    supabaseAdmin,
    botToken,
    alert,
    caller,
    verifiedBy,
    action,
    note,
    onClaimed,
  } = params;
  const nowIso = new Date().toISOString();
  const resolvedVerifiedBy = verifiedBy ?? caller?.id ?? null;

  if (action === "dismiss") {
    let { data: updatedRows, error: dismissError } = await supabaseAdmin
      .from("flood_alerts")
      .update({
        status: "dismissed",
        verified_by: resolvedVerifiedBy,
        verified_by_role: caller?.role ?? null,
        verified_at: nowIso,
      })
      .eq("id", alert.id)
      .eq("status", "pending_verification")
      .select("id");

    if (
      dismissError &&
      (dismissError.code === "42703" || dismissError.code === "PGRST204")
    ) {
      ({ data: updatedRows, error: dismissError } = await supabaseAdmin
        .from("flood_alerts")
        .update({
          status: "dismissed",
          verified_by: resolvedVerifiedBy,
          verified_at: nowIso,
        })
        .eq("id", alert.id)
        .eq("status", "pending_verification")
        .select("id"));
    }

    if (dismissError) {
      return { ok: false, status: 500, error: dismissError.message };
    }
    if (!updatedRows || updatedRows.length === 0) {
      return {
        ok: false,
        status: 409,
        alreadyHandled: true,
        error: "Flood alert was already processed.",
      };
    }

    await onClaimed?.();
    return { ok: true, status: "dismissed" };
  }

  if (!botToken) {
    return {
      ok: false,
      status: 500,
      error: "TELEGRAM_BOT_TOKEN is not configured.",
    };
  }

  // Atomically claim the pending alert before sending to prevent duplicate broadcasts
  let { data: claimedRows, error: claimError } = await supabaseAdmin
    .from("flood_alerts")
    .update({
      status: "broadcast",
      verified_by: resolvedVerifiedBy,
      verified_by_role: caller?.role ?? null,
      verified_at: nowIso,
    })
    .eq("id", alert.id)
    .eq("status", "pending_verification")
    .select("id");

  if (
    claimError &&
    (claimError.code === "42703" || claimError.code === "PGRST204")
  ) {
    ({ data: claimedRows, error: claimError } = await supabaseAdmin
      .from("flood_alerts")
      .update({
        status: "broadcast",
        verified_by: resolvedVerifiedBy,
        verified_at: nowIso,
      })
      .eq("id", alert.id)
      .eq("status", "pending_verification")
      .select("id"));
  }

  if (claimError) {
    return { ok: false, status: 500, error: claimError.message };
  }
  if (!claimedRows || claimedRows.length === 0) {
    return {
      ok: false,
      status: 409,
      alreadyHandled: true,
      error: "Flood alert was already processed.",
    };
  }

  await onClaimed?.();

  try {
    const { sent_count, failed_count, evacuation_plan } =
      await broadcastAlertToOptedInStaff({
        supabaseAdmin,
        botToken,
        alert,
        note,
      });

    return {
      ok: true,
      status: "broadcast",
      sent_count,
      failed_count,
      evacuation_plan,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 500,
      error: err?.message || "Failed to broadcast flood alert.",
    };
  }
}
