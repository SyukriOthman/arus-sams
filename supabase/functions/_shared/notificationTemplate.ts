// Shared loader and renderer for public.notification_template (template_id, type, message_body).
// Test: node --experimental-strip-types --test supabase/functions/_shared/notificationTemplate.test.ts

export type NotificationTemplateRow = {
  template_id: string | null;
  type: string;
  message_body: string;
  from_fallback: boolean;
};

export type TemplateVariables = {
  tier?: string | null;
  schoolName?: string | null;
  stationName?: string | null;
  waterLevel?: number | string | null;
  threshold?: number | string | null;
  message?: string | null;
  note?: string | null;
  createdAt?: string | null;
};

export type WorkflowTemplateVariables = {
  schoolName?: string | null;
  assetName?: string | null;
  assetTag?: string | null;
  location?: string | null;
  actorName?: string | null;
  decision?: string | null;
  note?: string | null;
  createdAt?: string | null;
};

/** Escapes Telegram Markdown v1 special characters in dynamic user/data values. */
export function escapeTelegramMarkdown(value: unknown): string {
  return String(value ?? "").replace(/([_*`[])/g, "\\$1");
}

/** Formats water level / threshold values to 2 decimal places when numeric. */
export function formatMetric(value: number | string | null | undefined): string {
  if (value === null || value === undefined || String(value).trim() === "") {
    return "0.00";
  }
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : String(value).trim();
}

/** Formats an ISO timestamp for Malaysia time (MYT / Asia/Kuala_Lumpur). */
export function formatMalaysiaTimestamp(iso?: string | null): string {
  const source = iso || new Date().toISOString();
  const date = new Date(source);
  if (Number.isNaN(date.getTime())) {
    return String(source);
  }
  try {
    return `${date.toLocaleString("en-MY", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })} MYT`;
  } catch {
    return date.toISOString();
  }
}

/** Deterministic fallback templates so notifications never fail when seed rows are missing. */
export function getDefaultTemplate(type: string): string {
  const key = String(type ?? "").toLowerCase().trim();

  if (key === "flood_pending_headmaster") {
    return [
      "🛡️ *ACTION REQUIRED — VERIFY {{TIER}} FLOOD ALERT*",
      "",
      "*School:* {{SCHOOL_NAME}}",
      "*Station:* {{STATION_NAME}}",
      "*Water Level:* {{WATER_LEVEL}} m (Threshold: {{THRESHOLD}} m)",
      "*Detected:* {{CREATED_AT}}",
      "",
      "{{MESSAGE}}",
      "",
      "Open *Arus-SAMS → Manage School Staff* to *Confirm & Broadcast* or *Dismiss* this alert.",
    ].join("\n");
  }

  if (key === "flood_danger" || key === "danger") {
    return [
      "🚨 *{{TIER}} — FLOOD ALERT*",
      "",
      "*School:* {{SCHOOL_NAME}}",
      "*Station:* {{STATION_NAME}}",
      "*Water Level:* {{WATER_LEVEL}} m (Threshold: {{THRESHOLD}} m)",
      "",
      "{{MESSAGE}}",
      "{{NOTE_BLOCK}}",
    ].join("\n");
  }

  if (key === "disposal_suggestion_received") {
    return [
      "📝 *DISPOSAL RECOMMENDATION RECEIVED*",
      "",
      "*School:* {{SCHOOL_NAME}}",
      "*Asset:* {{ASSET_NAME}} (`{{ASSET_TAG}}`)",
      "*Location:* {{LOCATION}}",
      "*Recommended by:* {{ACTOR_NAME}}",
      "*Date:* {{CREATED_AT}}",
      "{{NOTE_BLOCK}}",
      "",
      "Open *Arus-SAMS → Asset Disposal* to review and submit or dismiss this recommendation.",
    ].join("\n");
  }

  if (key === "disposal_suggestion_decided") {
    return [
      "📋 *DISPOSAL RECOMMENDATION UPDATE — {{DECISION}}*",
      "",
      "*School:* {{SCHOOL_NAME}}",
      "*Asset:* {{ASSET_NAME}} (`{{ASSET_TAG}}`)",
      "*Location:* {{LOCATION}}",
      "*Reviewed by:* {{ACTOR_NAME}}",
      "*Date:* {{CREATED_AT}}",
      "{{NOTE_BLOCK}}",
    ].join("\n");
  }

  if (key === "disposal_request_decided") {
    return [
      "🏛️ *MINISTRY DISPOSAL DECISION — {{DECISION}}*",
      "",
      "*School:* {{SCHOOL_NAME}}",
      "*Asset:* {{ASSET_NAME}} (`{{ASSET_TAG}}`)",
      "*Location:* {{LOCATION}}",
      "*Decided by:* {{ACTOR_NAME}}",
      "*Date:* {{CREATED_AT}}",
      "{{NOTE_BLOCK}}",
    ].join("\n");
  }

  if (key === "asset_audit_requested") {
    return [
      "🔎 *ASSET AUDIT REQUESTED*",
      "",
      "*School:* {{SCHOOL_NAME}}",
      "*Asset:* {{ASSET_NAME}} (`{{ASSET_TAG}}`)",
      "*Location:* {{LOCATION}}",
      "*Requested by:* {{ACTOR_NAME}}",
      "*Date:* {{CREATED_AT}}",
      "{{NOTE_BLOCK}}",
    ].join("\n");
  }

  if (key === "asset_move_decided") {
    return [
      "🚚 *ASSET MOVE REQUEST — {{DECISION}}*",
      "",
      "*School:* {{SCHOOL_NAME}}",
      "*Asset:* {{ASSET_NAME}} (`{{ASSET_TAG}}`)",
      "*Location:* {{LOCATION}}",
      "*Decided by:* {{ACTOR_NAME}}",
      "*Date:* {{CREATED_AT}}",
      "{{NOTE_BLOCK}}",
    ].join("\n");
  }

  if (key === "flood_warning" || key === "warning") {
    return [
      "⚠️ *{{TIER}} — FLOOD ALERT*",
      "",
      "*School:* {{SCHOOL_NAME}}",
      "*Station:* {{STATION_NAME}}",
      "*Water Level:* {{WATER_LEVEL}} m (Threshold: {{THRESHOLD}} m)",
      "",
      "{{MESSAGE}}",
      "{{NOTE_BLOCK}}",
    ].join("\n");
  }

  return [
    "🔔 *{{TIER}} — FLOOD WATCH*",
    "",
    "*School:* {{SCHOOL_NAME}}",
    "*Station:* {{STATION_NAME}}",
    "*Water Level:* {{WATER_LEVEL}} m (Threshold: {{THRESHOLD}} m)",
    "",
    "{{MESSAGE}}",
    "{{NOTE_BLOCK}}",
  ].join("\n");
}

/**
 * Loads a template row from public.notification_template matching the first available type
 * in `candidateTypes` priority order. Falls back to getDefaultTemplate() on missing rows or errors.
 */
export async function loadNotificationTemplate(
  supabaseAdmin: any,
  candidateTypes: string[]
): Promise<NotificationTemplateRow> {
  const cleanedTypes = candidateTypes
    .map((t) => String(t ?? "").trim())
    .filter((t) => t.length > 0);
  const primaryType = cleanedTypes[0] ?? "flood_alert";

  const fallback = (): NotificationTemplateRow => ({
    template_id: null,
    type: primaryType,
    message_body: getDefaultTemplate(primaryType),
    from_fallback: true,
  });

  if (cleanedTypes.length === 0) {
    return fallback();
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("notification_template")
      .select("template_id, type, message_body")
      .in("type", cleanedTypes);

    if (error || !Array.isArray(data) || data.length === 0) {
      return fallback();
    }

    for (const candidate of cleanedTypes) {
      const match = data.find(
        (row: any) =>
          row?.type === candidate &&
          typeof row?.message_body === "string" &&
          row.message_body.trim().length > 0
      );
      if (match) {
        return {
          template_id: match.template_id ?? null,
          type: match.type,
          message_body: match.message_body,
          from_fallback: false,
        };
      }
    }

    return fallback();
  } catch {
    return fallback();
  }
}

/**
 * Substitutes supported template tokens in a single pass with Telegram Markdown escaping
 * applied to every interpolated value before substitution (no double-interpolation).
 */
export function renderNotificationTemplate(
  templateBody: string,
  vars: TemplateVariables
): string {
  const trimmedNote = typeof vars.note === "string" ? vars.note.trim() : "";

  const tokenMap: Record<string, string> = {
    TIER: escapeTelegramMarkdown(String(vars.tier ?? "alert").toUpperCase()),
    SCHOOL_NAME: escapeTelegramMarkdown(vars.schoolName ?? "School"),
    STATION_NAME: escapeTelegramMarkdown(vars.stationName ?? "Unknown Station"),
    WATER_LEVEL: escapeTelegramMarkdown(formatMetric(vars.waterLevel)),
    THRESHOLD: escapeTelegramMarkdown(formatMetric(vars.threshold)),
    MESSAGE: escapeTelegramMarkdown(vars.message ?? ""),
    NOTE_BLOCK: trimmedNote
      ? `\n*Headmaster Note:* ${escapeTelegramMarkdown(trimmedNote)}`
      : "",
    CREATED_AT: escapeTelegramMarkdown(
      vars.createdAt ?? formatMalaysiaTimestamp(null)
    ),
  };

  return templateBody
    .replace(
      /\{\{(TIER|SCHOOL_NAME|STATION_NAME|WATER_LEVEL|THRESHOLD|MESSAGE|NOTE_BLOCK|CREATED_AT)\}\}/g,
      (_match, tokenName: string) => tokenMap[tokenName] ?? ""
    )
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}

/**
 * Single-pass renderer for operational workflow notifications (disposal, audit, move).
 * Escapes every interpolated value with Telegram Markdown v1 rules before substitution.
 */
export function renderWorkflowTemplate(
  templateBody: string,
  vars: WorkflowTemplateVariables
): string {
  const trimmedNote = typeof vars.note === "string" ? vars.note.trim() : "";

  const tokenMap: Record<string, string> = {
    SCHOOL_NAME: escapeTelegramMarkdown(vars.schoolName ?? "School"),
    ASSET_NAME: escapeTelegramMarkdown(vars.assetName ?? "Asset"),
    ASSET_TAG: escapeTelegramMarkdown(vars.assetTag ?? "-"),
    LOCATION: escapeTelegramMarkdown(vars.location ?? "Unassigned"),
    ACTOR_NAME: escapeTelegramMarkdown(vars.actorName ?? "Staff"),
    DECISION: escapeTelegramMarkdown(
      String(vars.decision ?? "UPDATED").toUpperCase()
    ),
    NOTE_BLOCK: trimmedNote
      ? `\n*Note:* ${escapeTelegramMarkdown(trimmedNote)}`
      : "",
    CREATED_AT: escapeTelegramMarkdown(
      vars.createdAt ?? formatMalaysiaTimestamp(null)
    ),
  };

  return templateBody
    .replace(
      /\{\{(SCHOOL_NAME|ASSET_NAME|ASSET_TAG|LOCATION|ACTOR_NAME|DECISION|NOTE_BLOCK|CREATED_AT)\}\}/g,
      (_match, tokenName: string) => tokenMap[tokenName] ?? ""
    )
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}
