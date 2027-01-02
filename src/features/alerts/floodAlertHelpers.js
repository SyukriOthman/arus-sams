// Pure state-transition and formatting helpers shared by App.jsx and FloodAlertsView.jsx.
// Test: node --experimental-strip-types --test src/features/alerts/floodAlertHelpers.test.js

export const TIER_SEVERITY = { danger: 3, warning: 2, alert: 1 };

export function areDemoControlsEnabled(env = import.meta?.env) {
  return (
    Boolean(env?.DEV) || env?.VITE_ENABLE_ALERT_SIMULATION === "true"
  );
}

export function getHighestSeverityAlert(alerts) {
  if (!alerts || alerts.length === 0) return null;
  return alerts.reduce((best, current) => {
    const bestRank = TIER_SEVERITY[String(best?.tier || "").toLowerCase()] || 0;
    const currRank =
      TIER_SEVERITY[String(current?.tier || "").toLowerCase()] || 0;
    if (currRank > bestRank) return current;
    if (currRank === bestRank) {
      const bestTime = best?.created_at
        ? new Date(best.created_at).getTime()
        : 0;
      const currTime = current?.created_at
        ? new Date(current.created_at).getTime()
        : 0;
      return currTime > bestTime ? current : best;
    }
    return best;
  }, alerts[0]);
}

export function getTierBadgeVariant(tier) {
  const normalized = String(tier || "").toLowerCase();
  if (normalized === "danger") return "danger";
  if (normalized === "warning") return "warning";
  return "alert";
}

export function formatMetric(value) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return "—";
  }
  const num = Number(value);
  return Number.isFinite(num) ? `${num.toFixed(2)}m` : "—";
}

export function summarizeDeliveries(rows) {
  if (!Array.isArray(rows)) return {};
  const summary = {};
  rows.forEach((row) => {
    if (!row?.alert_id) return;
    if (!summary[row.alert_id]) {
      summary[row.alert_id] = { sent: 0, failed: 0, total: 0 };
    }
    summary[row.alert_id].total += 1;
    if (row.status === "sent") {
      summary[row.alert_id].sent += 1;
    } else if (row.status === "failed") {
      summary[row.alert_id].failed += 1;
    }
  });
  return summary;
}

export function partitionAlerts(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const pending = list.filter((r) => r?.status === "pending_verification");
  const history = list.filter(
    (r) => r?.status === "broadcast" || r?.status === "dismissed"
  );
  const broadcastIds = history
    .filter((r) => r.status === "broadcast")
    .map((r) => r.id);
  return { pending, history, broadcastIds };
}

export function formatEvacuationFeedback(plan) {
  if (!plan || !plan.eligible) return "";
  if (plan.triggered) {
    return ` Evacuation list generated (${plan.order_count} task${
      plan.order_count === 1 ? "" : "s"
    }).`;
  }
  if (plan.already_active) {
    return ` Evacuation list already active (${plan.order_count} task${
      plan.order_count === 1 ? "" : "s"
    }).`;
  }
  if (plan.error) {
    return ` Evacuation list hook warning: ${plan.error}`;
  }
  return "";
}

export function formatSimulateFeedback(tier, data) {
  const tierLabel = String(tier || "danger").toUpperCase();
  if (data?.auto_broadcast) {
    const sent = data.sent_count ?? 0;
    const failed = data.failed_count ?? 0;
    const failedSuffix = failed > 0 ? ` (${failed} failed)` : "";
    return `Simulated ${tierLabel} alert auto-broadcast (${sent} sent${failedSuffix}) — no verification required.${formatEvacuationFeedback(
      data.evacuation_plan
    )}`;
  }

  const notified = data?.notified_count ?? 0;
  const failed = data?.failed_count ?? 0;
  const hmLabel = notified === 1 ? "headmaster" : "headmasters";
  const failedSuffix = failed > 0 ? ` (${failed} failed)` : "";
  return `Simulated ${tierLabel} alert created. Telegram ping sent to ${notified} ${hmLabel}${failedSuffix}.`;
}

export function resolveDemoWarningStatus(
  demoEscalation,
  pendingAlerts,
  historyAlerts
) {
  if (!demoEscalation) return null;
  if (
    Array.isArray(pendingAlerts) &&
    pendingAlerts.some((a) => a?.id === demoEscalation.warningAlertId)
  ) {
    return "pending_verification";
  }
  const match = Array.isArray(historyAlerts)
    ? historyAlerts.find((a) => a?.id === demoEscalation.warningAlertId)
    : null;
  return match?.status ?? "pending_verification";
}
