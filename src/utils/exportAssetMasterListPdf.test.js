import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeLocationText,
  resolveAssetGroupLocation,
  getShortHomeLocation,
  formatAssetStatusCell,
  formatLastAuditedCell,
  groupAssetsByLocation,
  buildAssetMasterListRow,
} from "./exportAssetMasterListPdf.js";

test("sanitizeLocationText replaces Unicode chevron separators with ASCII", () => {
  assert.equal(
    sanitizeLocationText("Block A \u203A Level 1 \u203A Room 101"),
    "Block A > Level 1 > Room 101",
  );
  assert.equal(sanitizeLocationText("  Lab 2  "), "Lab 2");
});

test("resolveAssetGroupLocation uses current location, falls back to home, then Unassigned", () => {
  const paths = {
    cur: "Block A \u203A Level 1 \u203A Safe Room",
    home: "Block B \u203A Ground \u203A Class 3A",
  };
  const names = { cur: "Safe Room", home: "Class 3A", onlyName: "Store" };

  assert.equal(
    resolveAssetGroupLocation(
      { location_id: "cur", home_location_id: "home" },
      paths,
      names,
    ),
    "Block A > Level 1 > Safe Room",
  );
  assert.equal(
    resolveAssetGroupLocation(
      { location_id: null, home_location_id: "home" },
      paths,
      names,
    ),
    "Block B > Ground > Class 3A",
  );
  assert.equal(
    resolveAssetGroupLocation(
      { location_id: "missing", home_location_id: "home" },
      paths,
      names,
    ),
    "Block B > Ground > Class 3A",
  );
  assert.equal(
    resolveAssetGroupLocation({ location_id: "onlyName" }, paths, names),
    "Store",
  );
  assert.equal(
    resolveAssetGroupLocation({ location_id: null }, paths, names),
    "Unassigned",
  );
});

test("getShortHomeLocation prefers locationNames then last path segment", () => {
  assert.equal(
    getShortHomeLocation(
      { home_location_id: "h1" },
      { h1: "Class 2B" },
      { h1: "Block A \u203A Class 2B" },
    ),
    "Class 2B",
  );
  assert.equal(
    getShortHomeLocation(
      { home_location_id: "h2" },
      {},
      { h2: "Block A \u203A Level 1 \u203A Library" },
    ),
    "Library",
  );
  assert.equal(
    getShortHomeLocation({ home_location_id: "missing" }, {}, {}),
    "Unassigned",
  );
});

test("formatAssetStatusCell preserves status precedence and appends Home note when moved", () => {
  const names = { home1: "Class 4A" };
  const paths = { home1: "Block B \u203A Class 4A" };

  assert.equal(
    formatAssetStatusCell({ status: "Disposal Approved" }, null, names, paths),
    "DISPOSAL APPROVED",
  );
  assert.equal(
    formatAssetStatusCell({ status: "Disposal Rejected" }, null, names, paths),
    "DISPOSAL REJECTED",
  );
  assert.equal(
    formatAssetStatusCell({ status: "Rejected" }, null, names, paths),
    "DISPOSAL REJECTED",
  );
  assert.equal(
    formatAssetStatusCell({ status: "Disposal Requested" }, null, names, paths),
    "DISPOSAL REQUESTED",
  );
  assert.equal(
    formatAssetStatusCell({ status: "Disposed" }, null, names, paths),
    "DISPOSED",
  );
  assert.equal(
    formatAssetStatusCell({ status: "Lost" }, null, names, paths),
    "LOST",
  );
  assert.equal(
    formatAssetStatusCell(
      { status: "Under Maintenance" },
      { usage_status: "In Use" },
      names,
      paths,
    ),
    "UNDER MAINTENANCE",
  );
  assert.equal(
    formatAssetStatusCell(
      { status: "Broken" },
      { usage_status: "In Use" },
      names,
      paths,
    ),
    "BROKEN",
  );
  assert.equal(
    formatAssetStatusCell(
      { status: "Active", home_location_id: "home1" },
      { usage_status: "In Use" },
      names,
      paths,
    ),
    "MOVED\nHome: Class 4A",
  );
  assert.equal(
    formatAssetStatusCell(
      { status: "Disposal Requested", home_location_id: "home1" },
      null,
      names,
      paths,
    ),
    "DISPOSAL REQUESTED\nHome: Class 4A",
  );
  assert.equal(
    formatAssetStatusCell(
      { status: "Active" },
      { usage_status: "In Use" },
      names,
      paths,
    ),
    "IN USE",
  );
  assert.equal(
    formatAssetStatusCell({ status: "Active" }, null, names, paths),
    "ACTIVE",
  );
  assert.equal(formatAssetStatusCell({}, null, names, paths), "UNKNOWN");
});

test("formatLastAuditedCell formats valid dates and falls back to Never", () => {
  assert.equal(formatLastAuditedCell(null), "Never");
  assert.equal(formatLastAuditedCell({ verified_at: "not-a-date" }), "Never");

  const expected = new Date("2026-11-15T08:00:00Z").toLocaleDateString(
    "en-MY",
    {
      day: "numeric",
      month: "short",
      year: "numeric",
    },
  );
  assert.equal(
    formatLastAuditedCell({ verified_at: "2026-11-15T08:00:00Z" }),
    expected,
  );
});

test("groupAssetsByLocation sorts alphabetically with Unassigned last and preserves order inside groups", () => {
  const paths = {
    a: "Block A \u203A Room 1",
    b: "Block B \u203A Room 2",
  };
  const assets = [
    { asset_id: "1", location_id: "b" },
    { asset_id: "2", location_id: null },
    { asset_id: "3", location_id: "a" },
    { asset_id: "4", location_id: "a" },
  ];

  const groups = groupAssetsByLocation(assets, paths, {});
  assert.deepEqual(
    groups.map((g) => [g.location, g.assets.map((a) => a.asset_id)]),
    [
      ["Block A > Room 1", ["3", "4"]],
      ["Block B > Room 2", ["1"]],
      ["Unassigned", ["2"]],
    ],
  );
});

test("buildAssetMasterListRow outputs compact 5-column row with fallbacks", () => {
  const row = buildAssetMasterListRow(
    {
      qr_code_id: "YBA1346-00012",
      asset_name: "Laptop",
      category: "ICT Equipment",
      status: "Active",
      home_location_id: "h1",
    },
    null,
    { h1: "Room 3" },
    {},
  );

  assert.deepEqual(row, [
    "YBA1346-00012",
    "Laptop",
    "ICT Equipment",
    "MOVED\nHome: Room 3",
    "Never",
  ]);

  const fallbackRow = buildAssetMasterListRow({}, null, {}, {});
  assert.deepEqual(fallbackRow, [
    "No QR",
    "Unnamed",
    "Uncategorized",
    "UNKNOWN",
    "Never",
  ]);
});
