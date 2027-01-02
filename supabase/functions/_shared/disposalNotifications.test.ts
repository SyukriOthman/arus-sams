import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizeDisposalNotification,
  dispatchDisposalNotification,
  isDisposalNotificationEvent,
  resolveDisposalRecipients,
} from "./disposalNotifications.ts";

function makeMockSupabase({
  staff = [],
  telegram = [],
  inspections = [],
  logs = [],
  templates = [],
}: {
  staff?: any[];
  telegram?: any[];
  inspections?: any[];
  logs?: any[];
  templates?: any[];
}) {
  return {
    from(table: string) {
      let rows: any[] = [];
      if (table === "staff") rows = staff.slice();
      else if (table === "staff_telegram") rows = telegram.slice();
      else if (table === "asset_inspection") rows = inspections.slice();
      else if (table === "log_history") rows = logs.slice();
      else if (table === "notification_template") rows = templates.slice();

      const chain: any = {
        select() {
          return chain;
        },
        eq(col: string, val: any) {
          rows = rows.filter((r) => r[col] === val);
          return chain;
        },
        in(col: string, vals: any[]) {
          rows = rows.filter((r) => vals.includes(r[col]));
          return chain;
        },
        not(col: string, op: string, val: any) {
          if (op === "is" && val === null) {
            rows = rows.filter((r) => r[col] !== null && r[col] !== undefined);
          }
          return chain;
        },
        ilike(col: string, pattern: string) {
          const prefix = pattern.replace(/%$/, "").toLowerCase();
          rows = rows.filter((r) =>
            String(r[col] ?? "").toLowerCase().startsWith(prefix),
          );
          return chain;
        },
        order() {
          return chain;
        },
        limit(n: number) {
          rows = rows.slice(0, n);
          return Promise.resolve({ data: rows, error: null });
        },
        then(resolve: any, reject?: any) {
          return Promise.resolve({ data: rows, error: null }).then(
            resolve,
            reject,
          );
        },
      };
      return chain;
    },
  };
}

test("isDisposalNotificationEvent accepts only the 3 disposal events", () => {
  assert.equal(
    isDisposalNotificationEvent("disposal_suggestion_received"),
    true,
  );
  assert.equal(
    isDisposalNotificationEvent("disposal_suggestion_decided"),
    true,
  );
  assert.equal(isDisposalNotificationEvent("disposal_request_decided"), true);
  assert.equal(isDisposalNotificationEvent("flood_danger"), false);
  assert.equal(isDisposalNotificationEvent(null), false);
});

test("authorizeDisposalNotification enforces role and school scope", () => {
  const hmA = { id: "hm-1", role: "headmaster", school_id: "sA" };
  const hmB = { id: "hm-2", role: "headmaster", school_id: "sB" };
  const atA = { id: "at-1", role: "asset_teacher", school_id: "sA" };
  const stA = { id: "st-1", role: "standard_teacher", school_id: "sA" };
  const admin = { id: "sa-1", role: "superadmin", school_id: null };

  assert.equal(
    authorizeDisposalNotification(atA, "disposal_suggestion_received", "sA").ok,
    true,
  );
  assert.equal(
    authorizeDisposalNotification(hmA, "disposal_suggestion_received", "sA").ok,
    true,
  );
  assert.equal(
    authorizeDisposalNotification(stA, "disposal_suggestion_received", "sA").ok,
    false,
  );
  assert.equal(
    authorizeDisposalNotification(hmB, "disposal_suggestion_received", "sA").ok,
    false,
  );

  assert.equal(
    authorizeDisposalNotification(hmA, "disposal_suggestion_decided", "sA").ok,
    true,
  );
  assert.equal(
    authorizeDisposalNotification(atA, "disposal_suggestion_decided", "sA").ok,
    false,
  );
  assert.equal(
    authorizeDisposalNotification(hmB, "disposal_suggestion_decided", "sA").ok,
    false,
  );

  assert.equal(
    authorizeDisposalNotification(admin, "disposal_request_decided", "sA").ok,
    true,
  );
  assert.equal(
    authorizeDisposalNotification(hmA, "disposal_request_decided", "sA").ok,
    false,
  );
});

test("resolveDisposalRecipients ignores alert_opt_in, dedupes chat IDs, and falls back to asset_teacher", async () => {
  const db = makeMockSupabase({
    staff: [
      { id: "hm-1", role: "headmaster", school_id: "sA" },
      { id: "at-1", role: "asset_teacher", school_id: "sA" },
      { id: "req-1", role: "headmaster", school_id: "sA" },
      { id: "rec-no-tg", role: "asset_teacher", school_id: "sA" },
    ],
    telegram: [
      { staff_id: "hm-1", telegram_chat_id: "100", alert_opt_in: false },
      { staff_id: "at-1", telegram_chat_id: "200", alert_opt_in: false },
      { staff_id: "req-1", telegram_chat_id: "100", alert_opt_in: false },
    ],
    logs: [
      {
        asset_id: "asset-fallback",
        staff_id: "rec-no-tg",
        log_details: "Disposal Recommendation: Beyond repair",
        log_timestamp: "2027-01-01T10:00:00Z",
      },
      {
        asset_id: "asset-direct",
        staff_id: "at-1",
        log_details: "Disposal Recommendation: Broken LCD",
        log_timestamp: "2027-01-01T11:00:00Z",
      },
    ],
  });

  const suggestionRecs = await resolveDisposalRecipients(db, {
    event: "disposal_suggestion_received",
    asset: { asset_id: "asset-direct", school_id: "sA" },
  });
  assert.deepEqual(
    suggestionRecs.map((r) => r.telegram_chat_id),
    ["100"],
  );

  const fallbackRecs = await resolveDisposalRecipients(db, {
    event: "disposal_suggestion_decided",
    asset: { asset_id: "asset-fallback", school_id: "sA" },
  });
  assert.deepEqual(
    fallbackRecs.map((r) => r.telegram_chat_id),
    ["200"],
  );

  const ministerRecs = await resolveDisposalRecipients(db, {
    event: "disposal_request_decided",
    asset: {
      asset_id: "asset-direct",
      school_id: "sA",
      disposal_requested_by: "req-1",
    },
  });
  assert.deepEqual(
    ministerRecs.map((r) => r.telegram_chat_id).sort(),
    ["100", "200"],
  );
});

test("dispatchDisposalNotification skips gracefully when bot token or recipients are missing", async () => {
  const db = makeMockSupabase({});
  const admin = { id: "sa-1", role: "superadmin", school_id: null };

  const noToken = await dispatchDisposalNotification(db, "", {
    caller: admin,
    event: "disposal_request_decided",
    asset: { asset_id: "a1", school_id: "sA" },
  });
  assert.deepEqual(noToken, {
    ok: true,
    notifiedCount: 0,
    failedCount: 0,
    skipped: true,
    reason: "bot_token_missing",
  });

  const noRecipients = await dispatchDisposalNotification(db, "tok-123", {
    caller: admin,
    event: "disposal_request_decided",
    asset: { asset_id: "a1", school_id: "sA" },
  });
  assert.deepEqual(noRecipients, {
    ok: true,
    notifiedCount: 0,
    failedCount: 0,
    skipped: true,
    reason: "no_linked_recipients",
  });
});

test("dispatchDisposalNotification loads DB template, renders variables, and sends", async () => {
  const db = makeMockSupabase({
    staff: [{ id: "hm-1", role: "headmaster", school_id: "sA" }],
    telegram: [{ staff_id: "hm-1", telegram_chat_id: "555" }],
    templates: [
      {
        template_id: "tpl-1",
        type: "disposal_suggestion_received",
        message_body:
          "DB {{SCHOOL_NAME}} | {{ASSET_NAME}} ({{ASSET_TAG}}) {{NOTE_BLOCK}}",
      },
    ],
  });

  const sent: Array<{ chatId: string; text: string }> = [];
  const res = await dispatchDisposalNotification(
    db,
    "tok-123",
    {
      caller: {
        id: "at-1",
        role: "asset_teacher",
        school_id: "sA",
        full_name: "Ali",
      },
      event: "disposal_suggestion_received",
      asset: {
        asset_id: "KPM/JPNSAR/YBA1346/H/25/10",
        asset_name: "Projector",
        qr_code_id: "YBA1346-00010",
        school_id: "sA",
      },
      schoolName: "SK Rantau Panjang",
      locationName: "Room 1",
      note: "Lamp dead",
    },
    {
      sendMessage: async (_token, chatId, text) => {
        sent.push({ chatId, text });
        return { status: "sent", errorMessage: null };
      },
    },
  );

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.skipped, false);
    assert.equal(res.notifiedCount, 1);
    assert.equal(res.fromFallback, false);
  }
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, "555");
  assert.match(sent[0].text, /DB SK Rantau Panjang \| Projector \(YBA1346-00010\)/);
  assert.match(sent[0].text, /\*Note:\* Lamp dead/);
});
