import test from "node:test";
import assert from "node:assert/strict";
import {
  isEvacuationTaskDone,
  formatEvacuationDoneCell,
  buildEvacuationTableRow,
} from "./exportEvacuationPdf.js";

test("isEvacuationTaskDone matches evacuated and completed case-insensitively", () => {
  assert.equal(isEvacuationTaskDone({ status: "evacuated" }), true);
  assert.equal(isEvacuationTaskDone({ status: "EVACUATED" }), true);
  assert.equal(isEvacuationTaskDone({ status: " completed " }), true);
  assert.equal(isEvacuationTaskDone({ status: "in_progress" }), false);
  assert.equal(isEvacuationTaskDone({ status: "pending" }), false);
  assert.equal(isEvacuationTaskDone({ status: "cancelled" }), false);
  assert.equal(isEvacuationTaskDone({}), false);
});

test("formatEvacuationDoneCell formats evacuated status compactly", () => {
  assert.equal(formatEvacuationDoneCell({ status: "evacuated" }), "[/]");
  assert.equal(
    formatEvacuationDoneCell({
      status: "evacuated",
      handled_by_name: "Othman Bin Unek",
    }),
    "[/]",
  );
  assert.equal(
    formatEvacuationDoneCell({ status: "EVACUATED", handled_by_name: "   " }),
    "[/]",
  );
  assert.equal(
    formatEvacuationDoneCell({
      status: "completed",
      handled_by_name: "Ali",
    }),
    "[/]",
  );
});

test("formatEvacuationDoneCell formats in_progress, pending, missing, and cancelled statuses", () => {
  assert.equal(formatEvacuationDoneCell({ status: "in_progress" }), "[   ]");
  assert.equal(
    formatEvacuationDoneCell({
      status: "in_progress",
      handled_by_name: "Siti",
    }),
    "[   ]",
  );
  assert.equal(formatEvacuationDoneCell({ status: "pending" }), "[   ]");
  assert.equal(formatEvacuationDoneCell({}), "[   ]");
  assert.equal(formatEvacuationDoneCell({ status: "cancelled" }), "-");
});

test("buildEvacuationTableRow builds row with formatted Done column", () => {
  const row = buildEvacuationTableRow(
    {
      rank: 2,
      asset_name: "Projector",
      asset_id: "KPM/JPNSAR/YBA1346/H/25/10",
      from_location: "Block A › Room 1",
      to_location: "Block B › Safe Room",
      status: "evacuated",
      handled_by_name: "Othman Bin Unek",
    },
    0,
  );

  assert.deepEqual(row, [
    "#2",
    "Projector (KPM/JPNSAR/YBA1346/H/25/10)",
    "Block A › Room 1",
    "Block B › Safe Room",
    "[/]",
  ]);
});
