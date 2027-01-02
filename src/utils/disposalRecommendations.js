export const DISPOSAL_LOCKED_STATUSES = [
  "Disposal Requested",
  "Disposal Approved",
  "Disposed",
];

export const NON_RECOMMENDABLE_STATUSES = [
  "Disposal Requested",
  "Disposal Approved",
  "Disposal Rejected",
  "Rejected",
  "Disposed",
  "Lost",
];

export const IN_REPAIR_STATUSES = ["Under Maintenance", "Broken"];

export function isInRepairStatus(status) {
  return status === "Under Maintenance" || status === "Broken";
}

export function isDisposalLockedStatus(status) {
  return DISPOSAL_LOCKED_STATUSES.includes(status);
}

export function formatDisposalRecommendationLog(note, context = "") {
  const cleaned = String(note || "").trim();
  const ctx = String(context || "").trim();
  const prefix = ctx
    ? `Disposal Recommendation (${ctx})`
    : "Disposal Recommendation";
  return cleaned ? `${prefix}: ${cleaned}` : prefix;
}

export function formatDisposalRecommendationDismissedLog(reason = "") {
  const cleaned = String(reason || "").trim();
  return cleaned
    ? `Disposal Recommendation Rejected: ${cleaned}`
    : "Disposal Recommendation Rejected";
}

export function isDisposalRecommendationDismissedLog(logDetails) {
  if (typeof logDetails !== "string") return false;
  return /^Disposal Recommendation\s+(?:Rejected|Dismissed)\b/i.test(
    logDetails.trim(),
  );
}

export function parseDisposalRecommendationLog(logDetails) {
  if (typeof logDetails !== "string") return null;
  if (isDisposalRecommendationDismissedLog(logDetails)) return null;
  const match = logDetails
    .trim()
    .match(/^Disposal Recommendation(?:\s*\([^)]*\))?\s*:?\s*(.*)$/i);
  if (!match) return null;
  const text = match[1].trim();
  return text || "Recommended for disposal";
}

function toTimestampMs(value) {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function setIfNewer(map, assetId, candidate) {
  if (!assetId || !candidate?.note) return;
  const existing = map[assetId];
  if (!existing) {
    map[assetId] = candidate;
    return;
  }

  const nextMs = toTimestampMs(candidate.recordedAt);
  const existingMs = toTimestampMs(existing.recordedAt);

  if (nextMs > existingMs) {
    map[assetId] = {
      ...candidate,
      proofUrl: candidate.proofUrl || existing.proofUrl || null,
    };
  } else if (
    nextMs === existingMs &&
    candidate.note.length > existing.note.length
  ) {
    map[assetId] = {
      ...candidate,
      proofUrl: candidate.proofUrl || existing.proofUrl || null,
    };
  } else if (!existing.proofUrl && candidate.proofUrl) {
    map[assetId] = {
      ...existing,
      proofUrl: candidate.proofUrl,
    };
  }
}

export function buildDisposalRecommendationMap(
  inspections = [],
  logRows = [],
) {
  const map = {};

  (inspections || []).forEach((row) => {
    if (!row || row.asset_condition !== "Recommended for Disposal") return;
    const parts = [row.remarks, row.follow_up_action]
      .map((part) => (typeof part === "string" ? part.trim() : ""))
      .filter(Boolean);
    const note =
      parts.length > 0
        ? parts.join(" · ")
        : "Recommended for disposal during audit";

    setIfNewer(map, row.asset_id, {
      note,
      source: "Audit",
      recordedAt: row.verified_at || null,
      author: row.inspector_name || null,
      proofUrl: row.image_url || null,
    });
  });

  (logRows || []).forEach((row) => {
    if (!row) return;
    const note = parseDisposalRecommendationLog(row.log_details);
    if (!note) return;

    setIfNewer(map, row.asset_id, {
      note,
      source: /\(Audit\)/i.test(String(row.log_details || ""))
        ? "Audit"
        : "Staff Note",
      recordedAt: row.log_timestamp || null,
      author: null,
      proofUrl: null,
    });
  });

  return map;
}

export function buildActiveRecommendationMap(
  assets = [],
  inspections = [],
  logRows = [],
) {
  const resolvedMsByAsset = {};

  const recordResolution = (assetId, timestamp) => {
    if (!assetId) return;
    const ms = toTimestampMs(timestamp);
    if (!resolvedMsByAsset[assetId] || ms > resolvedMsByAsset[assetId]) {
      resolvedMsByAsset[assetId] = ms;
    }
  };

  (inspections || []).forEach((row) => {
    if (row?.asset_condition === "Good") {
      recordResolution(row.asset_id, row.verified_at);
    }
  });

  (logRows || []).forEach((row) => {
    if (
      typeof row?.log_details === "string" &&
      (/^Marked Repaired\b/i.test(row.log_details.trim()) ||
        isDisposalRecommendationDismissedLog(row.log_details))
    ) {
      recordResolution(row.asset_id, row.log_timestamp);
    }
  });

  const allRecs = buildDisposalRecommendationMap(inspections, logRows);
  const eligibleIds = new Set(
    (assets || [])
      .filter((asset) => asset?.asset_id && !NON_RECOMMENDABLE_STATUSES.includes(asset.status))
      .map((asset) => asset.asset_id),
  );

  const active = {};
  Object.entries(allRecs).forEach(([assetId, rec]) => {
    if (!eligibleIds.has(assetId)) return;
    const recMs = toTimestampMs(rec.recordedAt);
    const resolvedMs = resolvedMsByAsset[assetId] || 0;
    if (resolvedMs > recMs) return;
    active[assetId] = rec;
  });

  return active;
}
