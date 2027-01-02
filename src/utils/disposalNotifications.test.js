import test from "node:test";
import assert from "node:assert/strict";
import { notifyDisposalEvent } from "./disposalNotifications.js";

test("notifyDisposalEvent skips empty event or assetId without invoking", async () => {
  let called = false;
  const client = {
    functions: {
      invoke: async () => {
        called = true;
        return { data: {}, error: null };
      },
    },
  };

  assert.deepEqual(
    await notifyDisposalEvent({ event: "", assetId: "a1" }, client),
    { ok: false, skipped: true },
  );
  assert.deepEqual(
    await notifyDisposalEvent(
      { event: "disposal_suggestion_received", assetId: "" },
      client,
    ),
    { ok: false, skipped: true },
  );
  assert.equal(called, false);
});

test("notifyDisposalEvent sends trimmed payload and returns ok on success", async () => {
  const calls = [];
  const client = {
    functions: {
      invoke: async (name, opts) => {
        calls.push({ name, opts });
        return { data: { ok: true, notifiedCount: 1 }, error: null };
      },
    },
  };

  const res = await notifyDisposalEvent(
    {
      event: "disposal_request_decided",
      assetId: "KPM/JPNSAR/YBA1346/H/25/10",
      decision: "  Approved  ",
      note: "  Proceed with write-off  ",
    },
    client,
  );

  assert.equal(res.ok, true);
  assert.deepEqual(calls, [
    {
      name: "notify-disposal-event",
      opts: {
        body: {
          event: "disposal_request_decided",
          asset_id: "KPM/JPNSAR/YBA1346/H/25/10",
          decision: "Approved",
          note: "Proceed with write-off",
        },
      },
    },
  ]);
});

test("notifyDisposalEvent never throws on invoke error or rejection", async () => {
  const errorClient = {
    functions: {
      invoke: async () => ({ data: null, error: { message: "502 Bad Gateway" } }),
    },
  };
  const throwingClient = {
    functions: {
      invoke: async () => {
        throw new Error("Network offline");
      },
    },
  };

  assert.deepEqual(
    await notifyDisposalEvent(
      { event: "disposal_suggestion_decided", assetId: "a1", decision: "Dismissed" },
      errorClient,
    ),
    { ok: false, skipped: true, error: "502 Bad Gateway" },
  );
  assert.deepEqual(
    await notifyDisposalEvent(
      { event: "disposal_suggestion_received", assetId: "a1", note: "Broken" },
      throwingClient,
    ),
    { ok: false, skipped: true, error: "Network offline" },
  );
});
