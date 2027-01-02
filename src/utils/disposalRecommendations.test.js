import test from "node:test";
import assert from "node:assert/strict";
import {
  DISPOSAL_LOCKED_STATUSES,
  NON_RECOMMENDABLE_STATUSES,
  IN_REPAIR_STATUSES,
  isInRepairStatus,
  isDisposalLockedStatus,
  formatDisposalRecommendationLog,
  formatDisposalRecommendationDismissedLog,
  isDisposalRecommendationDismissedLog,
  parseDisposalRecommendationLog,
  buildDisposalRecommendationMap,
  buildActiveRecommendationMap,
} from "./disposalRecommendations.js";

test("status helpers match In Repair, disposal-locked, and non-recommendable statuses", () => {
  assert.deepEqual(IN_REPAIR_STATUSES, ["Under Maintenance", "Broken"]);
  assert.deepEqual(DISPOSAL_LOCKED_STATUSES, [
    "Disposal Requested",
    "Disposal Approved",
    "Disposed",
  ]);
  assert.deepEqual(NON_RECOMMENDABLE_STATUSES, [
    "Disposal Requested",
    "Disposal Approved",
    "Disposal Rejected",
    "Rejected",
    "Disposed",
    "Lost",
  ]);

  assert.equal(isInRepairStatus("Under Maintenance"), true);
  assert.equal(isInRepairStatus("Broken"), true);
  assert.equal(isInRepairStatus("Active"), false);

  assert.equal(isDisposalLockedStatus("Disposal Requested"), true);
  assert.equal(isDisposalLockedStatus("Disposal Approved"), true);
  assert.equal(isDisposalLockedStatus("Disposed"), true);
  assert.equal(isDisposalLockedStatus("Disposal Rejected"), false);
  assert.equal(isDisposalLockedStatus("Under Maintenance"), false);
});

test("format and parse disposal recommendation and dismissal log strings", () => {
  assert.equal(
    formatDisposalRecommendationLog("Repair cost exceeds value"),
    "Disposal Recommendation: Repair cost exceeds value",
  );
  assert.equal(
    formatDisposalRecommendationLog("Cracked LCD", "Audit"),
    "Disposal Recommendation (Audit): Cracked LCD",
  );
  assert.equal(
    parseDisposalRecommendationLog(
      "Disposal Recommendation (Audit): Cracked LCD",
    ),
    "Cracked LCD",
  );
  assert.equal(
    parseDisposalRecommendationLog("Disposal Recommendation: Beyond repair"),
    "Beyond repair",
  );
  assert.equal(
    parseDisposalRecommendationLog("Disposal Recommendation"),
    "Recommended for disposal",
  );
  assert.equal(parseDisposalRecommendationLog("Audit: Condition=Good"), null);

  assert.equal(
    formatDisposalRecommendationDismissedLog("Can still be repaired"),
    "Disposal Recommendation Rejected: Can still be repaired",
  );
  assert.equal(
    formatDisposalRecommendationDismissedLog("   "),
    "Disposal Recommendation Rejected",
  );
  assert.equal(
    isDisposalRecommendationDismissedLog(
      "Disposal Recommendation Rejected: Can still be repaired",
    ),
    true,
  );
  assert.equal(
    isDisposalRecommendationDismissedLog("Disposal Recommendation Dismissed"),
    true,
  );
  assert.equal(
    isDisposalRecommendationDismissedLog("Disposal Recommendation: Broken"),
    false,
  );
  assert.equal(
    parseDisposalRecommendationLog(
      "Disposal Recommendation Rejected: Can still be repaired",
    ),
    null,
  );
  assert.equal(
    parseDisposalRecommendationLog(
      "Disposal Recommendation Dismissed: Duplicate",
    ),
    null,
  );
});

test("buildDisposalRecommendationMap keeps newest note and preserves proofUrl", () => {
  const inspections = [
    {
      asset_id: "a1",
      asset_condition: "Recommended for Disposal",
      remarks: "Motherboard dead",
      follow_up_action: "Submit disposal form",
      inspector_name: "Ali",
      image_url: "https://example.com/audit-proof.jpg",
      verified_at: "2026-12-10T09:00:00Z",
    },
    {
      asset_id: "a2",
      asset_condition: "Damaged",
      remarks: "Minor scratch",
      verified_at: "2026-12-15T09:00:00Z",
    },
    {
      asset_id: "a3",
      asset_condition: "Recommended for Disposal",
      remarks: "",
      follow_up_action: "",
      inspector_name: "Siti",
      verified_at: "2026-12-01T09:00:00Z",
    },
  ];

  const logs = [
    {
      asset_id: "a1",
      log_details: "Disposal Recommendation: Technician confirmed unfixable",
      log_timestamp: "2026-12-20T10:00:00Z",
    },
    {
      asset_id: "a3",
      log_details: "Disposal Recommendation (Audit): Screen shattered",
      log_timestamp: "2026-12-01T09:00:00Z",
    },
    {
      asset_id: "a2",
      log_details: "Audit: Condition=Damaged, Usage=In Use",
      log_timestamp: "2026-12-15T09:00:00Z",
    },
  ];

  const map = buildDisposalRecommendationMap(inspections, logs);

  assert.deepEqual(map.a1, {
    note: "Technician confirmed unfixable",
    source: "Staff Note",
    recordedAt: "2026-12-20T10:00:00Z",
    author: null,
    proofUrl: "https://example.com/audit-proof.jpg",
  });
  assert.equal(map.a2, undefined);
  assert.deepEqual(map.a3, {
    note: "Recommended for disposal during audit",
    source: "Audit",
    recordedAt: "2026-12-01T09:00:00Z",
    author: "Siti",
    proofUrl: null,
  });
});

test("buildActiveRecommendationMap excludes non-recommendable and resolved assets", () => {
  const assets = [
    { asset_id: "keep-active", status: "Active" },
    { asset_id: "keep-repair", status: "Under Maintenance" },
    { asset_id: "drop-req", status: "Disposal Requested" },
    { asset_id: "drop-appr", status: "Disposal Approved" },
    { asset_id: "drop-rej", status: "Disposal Rejected" },
    { asset_id: "drop-disposed", status: "Disposed" },
    { asset_id: "drop-lost", status: "Lost" },
    { asset_id: "cleared-repair", status: "Active" },
    { asset_id: "cleared-good", status: "Active" },
    { asset_id: "dismissed-rec", status: "Under Maintenance" },
    { asset_id: "re-recommended", status: "Broken" },
    { asset_id: "re-rec-after-dismiss", status: "Broken" },
  ];

  const inspections = [
    {
      asset_id: "keep-active",
      asset_condition: "Recommended for Disposal",
      remarks: "Unfixable",
      image_url: "https://example.com/keep.jpg",
      verified_at: "2026-12-10T09:00:00Z",
    },
    {
      asset_id: "cleared-good",
      asset_condition: "Recommended for Disposal",
      remarks: "Old rec",
      verified_at: "2026-12-01T09:00:00Z",
    },
    {
      asset_id: "cleared-good",
      asset_condition: "Good",
      verified_at: "2026-12-15T09:00:00Z",
    },
  ];

  const logs = [
    {
      asset_id: "keep-repair",
      log_details: "Disposal Recommendation: Parts discontinued",
      log_timestamp: "2026-12-12T09:00:00Z",
    },
    {
      asset_id: "drop-req",
      log_details: "Disposal Recommendation: Should hide",
      log_timestamp: "2026-12-12T09:00:00Z",
    },
    {
      asset_id: "drop-appr",
      log_details: "Disposal Recommendation: Should hide",
      log_timestamp: "2026-12-12T09:00:00Z",
    },
    {
      asset_id: "drop-rej",
      log_details: "Disposal Recommendation: Should hide",
      log_timestamp: "2026-12-12T09:00:00Z",
    },
    {
      asset_id: "drop-disposed",
      log_details: "Disposal Recommendation: Should hide",
      log_timestamp: "2026-12-12T09:00:00Z",
    },
    {
      asset_id: "drop-lost",
      log_details: "Disposal Recommendation: Should hide",
      log_timestamp: "2026-12-12T09:00:00Z",
    },
    {
      asset_id: "cleared-repair",
      log_details: "Disposal Recommendation: Old rec",
      log_timestamp: "2026-12-01T09:00:00Z",
    },
    {
      asset_id: "cleared-repair",
      log_details: "Marked Repaired: Returned from Broken to Active",
      log_timestamp: "2026-12-05T09:00:00Z",
    },
    {
      asset_id: "dismissed-rec",
      log_details: "Disposal Recommendation: Old suggestion",
      log_timestamp: "2026-12-01T09:00:00Z",
    },
    {
      asset_id: "dismissed-rec",
      log_details: "Disposal Recommendation Rejected: Repairable locally",
      log_timestamp: "2026-12-08T09:00:00Z",
    },
    {
      asset_id: "re-recommended",
      log_details: "Marked Repaired: Returned from Broken to Active",
      log_timestamp: "2026-12-05T09:00:00Z",
    },
    {
      asset_id: "re-recommended",
      log_details: "Disposal Recommendation: Failed again",
      log_timestamp: "2026-12-20T09:00:00Z",
    },
    {
      asset_id: "re-rec-after-dismiss",
      log_details: "Disposal Recommendation: First note",
      log_timestamp: "2026-12-01T09:00:00Z",
    },
    {
      asset_id: "re-rec-after-dismiss",
      log_details: "Disposal Recommendation Rejected: Try servicing",
      log_timestamp: "2026-12-05T09:00:00Z",
    },
    {
      asset_id: "re-rec-after-dismiss",
      log_details: "Disposal Recommendation: Service failed",
      log_timestamp: "2026-12-18T09:00:00Z",
    },
  ];

  const active = buildActiveRecommendationMap(assets, inspections, logs);
  assert.deepEqual(Object.keys(active).sort(), [
    "keep-active",
    "keep-repair",
    "re-rec-after-dismiss",
    "re-recommended",
  ]);
  assert.equal(active["keep-active"].proofUrl, "https://example.com/keep.jpg");
  assert.equal(active["dismissed-rec"], undefined);
});
