// Shared role-check, recipient routing, and Telegram dispatch helpers for notify-disposal-event.
// Test: node --experimental-strip-types --test supabase/functions/_shared/disposalNotifications.test.ts

import { sendTelegramMarkdown } from "./floodAlertActions.ts";
import {
  formatMalaysiaTimestamp,
  loadNotificationTemplate,
  renderWorkflowTemplate,
} from "./notificationTemplate.ts";

export const DISPOSAL_NOTIFICATION_EVENTS = [
  "disposal_suggestion_received",
  "disposal_suggestion_decided",
  "disposal_request_decided",
] as const;

export type DisposalNotificationEvent =
  (typeof DISPOSAL_NOTIFICATION_EVENTS)[number];

export type DisposalCaller = {
  id: string;
  role: string | null;
  school_id: string | null;
  full_name?: string | null;
};

export type DisposalAssetRow = {
  asset_id: string;
  asset_name?: string | null;
  qr_code_id?: string | null;
  school_id: string;
  location_id?: number | string | null;
  disposal_requested_by?: string | null;
};

export function isDisposalNotificationEvent(
  value: unknown,
): value is DisposalNotificationEvent {
  return (
    typeof value === "string" &&
    (DISPOSAL_NOTIFICATION_EVENTS as readonly string[]).includes(value)
  );
}

export function authorizeDisposalNotification(
  caller: DisposalCaller | null,
  event: DisposalNotificationEvent,
  assetSchoolId: string | null | undefined,
): { ok: true } | { ok: false; status: 403; error: string } {
  const role = String(caller?.role ?? "")
    .toLowerCase()
    .trim();
  const sameSchool =
    Boolean(caller?.school_id) &&
    Boolean(assetSchoolId) &&
    String(caller?.school_id) === String(assetSchoolId);

  if (event === "disposal_suggestion_received") {
    if ((role === "asset_teacher" || role === "headmaster") && sameSchool) {
      return { ok: true };
    }
    return {
      ok: false,
      status: 403,
      error:
        "Only an Asset Teacher or Headmaster of this school may send a disposal suggestion notification.",
    };
  }

  if (event === "disposal_suggestion_decided") {
    if (role === "headmaster" && sameSchool) {
      return { ok: true };
    }
    return {
      ok: false,
      status: 403,
      error:
        "Only the Headmaster of this school may send a disposal suggestion decision notification.",
    };
  }

  if (event === "disposal_request_decided") {
    if (role === "superadmin") {
      return { ok: true };
    }
    return {
      ok: false,
      status: 403,
      error:
        "Only a Ministry administrator may send a disposal decision notification.",
    };
  }

  return {
    ok: false,
    status: 403,
    error: "Unauthorized disposal notification event.",
  };
}

async function fetchLinkedChatRows(
  supabaseAdmin: any,
  staffIds: string[],
): Promise<Array<{ staff_id: string; telegram_chat_id: string }>> {
  const uniqueIds = Array.from(new Set(staffIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const { data, error } = await supabaseAdmin
    .from("staff_telegram")
    .select("staff_id, telegram_chat_id")
    .in("staff_id", uniqueIds)
    .not("telegram_chat_id", "is", null);

  if (error || !Array.isArray(data)) return [];

  const seenChatIds = new Set<string>();
  const rows: Array<{ staff_id: string; telegram_chat_id: string }> = [];
  for (const row of data) {
    const chatId = String(row?.telegram_chat_id ?? "").trim();
    if (!chatId || seenChatIds.has(chatId)) continue;
    seenChatIds.add(chatId);
    rows.push({ staff_id: row.staff_id, telegram_chat_id: chatId });
  }
  return rows;
}

async function findRecommendingStaffId(
  supabaseAdmin: any,
  assetId: string,
): Promise<string | null> {
  const [inspRes, logRes] = await Promise.all([
    supabaseAdmin
      .from("asset_inspection")
      .select("staff_id, verified_at")
      .eq("asset_id", assetId)
      .eq("asset_condition", "Recommended for Disposal")
      .not("staff_id", "is", null)
      .order("verified_at", { ascending: false })
      .limit(1)
      .then(
        (res: any) => res,
        () => ({ data: [], error: null }),
      ),
    supabaseAdmin
      .from("log_history")
      .select("staff_id, log_details, log_timestamp")
      .eq("asset_id", assetId)
      .ilike("log_details", "Disposal Recommendation%")
      .not("staff_id", "is", null)
      .order("log_timestamp", { ascending: false })
      .limit(10)
      .then(
        (res: any) => res,
        () => ({ data: [], error: null }),
      ),
  ]);

  const inspRow =
    !inspRes?.error && Array.isArray(inspRes?.data) ? inspRes.data[0] : null;
  const logRow =
    !logRes?.error && Array.isArray(logRes?.data)
      ? logRes.data.find(
          (r: any) =>
            typeof r?.log_details === "string" &&
            !/^Disposal Recommendation\s+(?:Rejected|Dismissed)\b/i.test(
              r.log_details.trim(),
            ),
        )
      : null;

  const inspMs = inspRow?.verified_at
    ? new Date(inspRow.verified_at).getTime()
    : 0;
  const logMs = logRow?.log_timestamp
    ? new Date(logRow.log_timestamp).getTime()
    : 0;

  if (logRow?.staff_id && logMs >= inspMs) {
    return String(logRow.staff_id);
  }
  if (inspRow?.staff_id) {
    return String(inspRow.staff_id);
  }
  return null;
}

export async function resolveDisposalRecipients(
  supabaseAdmin: any,
  params: { event: DisposalNotificationEvent; asset: DisposalAssetRow },
): Promise<Array<{ staff_id: string; telegram_chat_id: string }>> {
  const { event, asset } = params;

  if (event === "disposal_suggestion_received") {
    const { data: headmasters, error } = await supabaseAdmin
      .from("staff")
      .select("id")
      .eq("school_id", asset.school_id)
      .eq("role", "headmaster");
    if (error || !Array.isArray(headmasters)) return [];
    return await fetchLinkedChatRows(
      supabaseAdmin,
      headmasters.map((h: any) => h.id),
    );
  }

  if (event === "disposal_suggestion_decided") {
    const recommenderId = await findRecommendingStaffId(
      supabaseAdmin,
      asset.asset_id,
    );
    if (recommenderId) {
      const direct = await fetchLinkedChatRows(supabaseAdmin, [recommenderId]);
      if (direct.length > 0) return direct;
    }

    const { data: assetTeachers, error } = await supabaseAdmin
      .from("staff")
      .select("id")
      .eq("school_id", asset.school_id)
      .eq("role", "asset_teacher");
    if (error || !Array.isArray(assetTeachers)) return [];
    return await fetchLinkedChatRows(
      supabaseAdmin,
      assetTeachers.map((t: any) => t.id),
    );
  }

  // disposal_request_decided -> school headmaster + school asset_teacher + requester if distinct
  const { data: roleRows, error } = await supabaseAdmin
    .from("staff")
    .select("id")
    .eq("school_id", asset.school_id)
    .in("role", ["headmaster", "asset_teacher"]);
  if (error || !Array.isArray(roleRows)) return [];

  const targetIds = roleRows.map((r: any) => r.id).filter(Boolean);
  if (asset.disposal_requested_by) {
    targetIds.push(asset.disposal_requested_by);
  }
  return await fetchLinkedChatRows(supabaseAdmin, targetIds);
}

export type DispatchDisposalNotificationResult =
  | {
      ok: true;
      notifiedCount: number;
      failedCount: number;
      skipped: boolean;
      reason?: string;
      templateType?: string;
      fromFallback?: boolean;
    }
  | { ok: false; status: 403; error: string };

export async function dispatchDisposalNotification(
  supabaseAdmin: any,
  botToken: string,
  params: {
    caller: DisposalCaller | null;
    event: DisposalNotificationEvent;
    asset: DisposalAssetRow;
    schoolName?: string | null;
    locationName?: string | null;
    decision?: string | null;
    note?: string | null;
    createdAt?: string | null;
  },
  deps?: {
    sendMessage?: typeof sendTelegramMarkdown;
  },
): Promise<DispatchDisposalNotificationResult> {
  const auth = authorizeDisposalNotification(
    params.caller,
    params.event,
    params.asset.school_id,
  );
  if (!auth.ok) return auth;

  if (!botToken?.trim()) {
    return {
      ok: true,
      notifiedCount: 0,
      failedCount: 0,
      skipped: true,
      reason: "bot_token_missing",
    };
  }

  const recipients = await resolveDisposalRecipients(supabaseAdmin, {
    event: params.event,
    asset: params.asset,
  });

  if (recipients.length === 0) {
    return {
      ok: true,
      notifiedCount: 0,
      failedCount: 0,
      skipped: true,
      reason: "no_linked_recipients",
    };
  }

  const template = await loadNotificationTemplate(supabaseAdmin, [
    params.event,
  ]);
  const text = renderWorkflowTemplate(template.message_body, {
    schoolName: params.schoolName ?? "School",
    assetName: params.asset.asset_name ?? params.asset.asset_id,
    assetTag: params.asset.qr_code_id || params.asset.asset_id,
    location: params.locationName ?? "Unassigned",
    actorName: params.caller?.full_name ?? params.caller?.role ?? "Staff",
    decision: params.decision ?? "",
    note: params.note ?? "",
    createdAt: formatMalaysiaTimestamp(params.createdAt ?? null),
  });

  const sender = deps?.sendMessage ?? sendTelegramMarkdown;
  let notifiedCount = 0;
  let failedCount = 0;

  for (const recipient of recipients) {
    const result = await sender(botToken, recipient.telegram_chat_id, text);
    if (result.status === "sent") {
      notifiedCount += 1;
    } else {
      failedCount += 1;
    }
  }

  return {
    ok: true,
    notifiedCount,
    failedCount,
    skipped: false,
    templateType: template.type,
    fromFallback: template.from_fallback,
  };
}
