import test from "node:test";
import assert from "node:assert/strict";
import {
  areDemoControlsEnabled,
  formatEvacuationFeedback,
  formatMetric,
  formatSimulateFeedback,
  getHighestSeverityAlert,
  getTierBadgeVariant,
  partitionAlerts,
  resolveDemoWarningStatus,
  summarizeDeliveries,
} from "./floodAlertHelpers.js";

test("getHighestSeverityAlert selects danger > warning > alert and breaks ties by newest timestamp", () => {
  assert.equal(getHighestSeverityAlert([]), null);
  assert.equal(getHighestSeverityAlert(null), null);

  const alertOld = { id: "a1", tier: "alert", created_at: "2026-12-30T08:00:00Z" };
  const warningOld = { id: "w1", tier: "warning", created_at: "2026-12-30T08:05:00Z" };
  const warningNew = { id: "w2", tier: "warning", created_at: "2026-12-30T08:15:00Z" };
  const danger = { id: "d1", tier: "danger", created_at: "2026-12-30T08:01:00Z" };

  assert.equal(getHighestSeverityAlert([alertOld])?.id, "a1");
  assert.equal(getHighestSeverityAlert([alertOld, warningOld, warningNew])?.id, "w2");
  assert.equal(getHighestSeverityAlert([alertOld, warningNew, danger])?.id, "d1");
});

test("getTierBadgeVariant and formatMetric normalize values safely", () => {
  assert.equal(getTierBadgeVariant("danger"), "danger");
  assert.equal(getTierBadgeVariant("WARNING"), "warning");
  assert.equal(getTierBadgeVariant("alert"), "alert");
  assert.equal(getTierBadgeVariant("unknown"), "alert");

  assert.equal(formatMetric(4.5), "4.50m");
  assert.equal(formatMetric("3.2"), "3.20m");
  assert.equal(formatMetric(null), "—");
  assert.equal(formatMetric(""), "—");
  assert.equal(formatMetric("not-a-number"), "—");
});

test("summarizeDeliveries aggregates sent/failed counts per alert and ignores invalid rows", () => {
  const result = summarizeDeliveries([
    null,
    { status: "sent" },
    { alert_id: "a1", status: "sent" },
    { alert_id: "a1", status: "sent" },
    { alert_id: "a1", status: "failed" },
    { alert_id: "a2", status: "failed" },
  ]);

  assert.deepEqual(result, {
    a1: { sent: 2, failed: 1, total: 3 },
    a2: { sent: 0, failed: 1, total: 1 },
  });
  assert.deepEqual(summarizeDeliveries(null), {});
});

test("partitionAlerts separates pending_verification, history, and broadcastIds", () => {
  const { pending, history, broadcastIds } = partitionAlerts([
    { id: "1", status: "pending_verification" },
    { id: "2", status: "broadcast" },
    { id: "3", status: "dismissed" },
    { id: "4", status: "broadcast" },
    { id: "5", status: "unknown" },
  ]);

  assert.deepEqual(pending.map((r) => r.id), ["1"]);
  assert.deepEqual(history.map((r) => r.id), ["2", "3", "4"]);
  assert.deepEqual(broadcastIds, ["2", "4"]);
});

test("formatEvacuationFeedback and formatSimulateFeedback format all states cleanly", () => {
  assert.equal(formatEvacuationFeedback(null), "");
  assert.equal(formatEvacuationFeedback({ eligible: false }), "");
  assert.equal(
    formatEvacuationFeedback({ eligible: true, triggered: true, order_count: 1 }),
    " Evacuation list generated (1 task)."
  );
  assert.equal(
    formatEvacuationFeedback({ eligible: true, triggered: true, order_count: 4 }),
    " Evacuation list generated (4 tasks)."
  );
  assert.equal(
    formatEvacuationFeedback({ eligible: true, already_active: true, order_count: 3 }),
    " Evacuation list already active (3 tasks)."
  );
  assert.equal(
    formatEvacuationFeedback({ eligible: true, triggered: false, error: "Access Denied" }),
    " Evacuation list hook warning: Access Denied"
  );

  assert.equal(
    formatSimulateFeedback("danger", {
      auto_broadcast: true,
      sent_count: 2,
      failed_count: 1,
      evacuation_plan: { eligible: true, triggered: true, order_count: 5 },
    }),
    "Simulated DANGER alert auto-broadcast (2 sent (1 failed)) — no verification required. Evacuation list generated (5 tasks)."
  );

  assert.equal(
    formatSimulateFeedback("warning", {
      auto_broadcast: false,
      notified_count: 1,
      failed_count: 0,
    }),
    "Simulated WARNING alert created. Telegram ping sent to 1 headmaster."
  );

  assert.equal(
    formatSimulateFeedback("warning", {
      auto_broadcast: false,
      notified_count: 2,
      failed_count: 1,
    }),
    "Simulated WARNING alert created. Telegram ping sent to 2 headmasters (1 failed)."
  );
});

test("resolveDemoWarningStatus tracks warning lifecycle transitions", () => {
  const demo = { warningAlertId: "w-1" };

  assert.equal(resolveDemoWarningStatus(null, [], []), null);
  assert.equal(
    resolveDemoWarningStatus(demo, [{ id: "w-1", status: "pending_verification" }], []),
    "pending_verification"
  );
  assert.equal(
    resolveDemoWarningStatus(demo, [], [{ id: "w-1", status: "broadcast" }]),
    "broadcast"
  );
  assert.equal(
    resolveDemoWarningStatus(demo, [], [{ id: "w-1", status: "dismissed" }]),
    "dismissed"
  );
  assert.equal(resolveDemoWarningStatus(demo, [], []), "pending_verification");
});

test("areDemoControlsEnabled is false in prod without flag and true in DEV or with flag", () => {
  assert.equal(areDemoControlsEnabled({ DEV: false }), false);
  assert.equal(
    areDemoControlsEnabled({ DEV: false, VITE_ENABLE_ALERT_SIMULATION: "false" }),
    false
  );
  assert.equal(areDemoControlsEnabled({}), false);
  assert.equal(areDemoControlsEnabled({ DEV: true }), true);
  assert.equal(
    areDemoControlsEnabled({ DEV: false, VITE_ENABLE_ALERT_SIMULATION: "true" }),
    true
  );
});
