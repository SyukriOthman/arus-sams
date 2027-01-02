// One-time backfill for public.staff_telegram.telegram_username using Telegram getChat API.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... TELEGRAM_BOT_TOKEN=... node scripts/backfill-telegram-usernames.mjs
// Optional: pass --dry-run to preview without updating rows.

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadDotEnvIfPresent() {
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  }
}

function normalizeUsername(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^@+/, "");
  return cleaned || null;
}

async function main() {
  loadDotEnvIfPresent();

  const dryRun = process.argv.includes("--dry-run");
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.SB_SECRET_KEY;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;

  const missing = [];
  if (!supabaseUrl) missing.push("SUPABASE_URL");
  if (!serviceRoleKey) missing.push("SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_KEY)");
  if (!botToken) missing.push("TELEGRAM_BOT_TOKEN");

  if (missing.length > 0) {
    console.error(`Missing required environment variable(s): ${missing.join(", ")}`);
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: rows, error } = await supabase
    .from("staff_telegram")
    .select("staff_id, telegram_chat_id")
    .not("telegram_chat_id", "is", null)
    .is("telegram_username", null);

  if (error) {
    console.error("Failed to query public.staff_telegram:", error.message);
    process.exit(1);
  }

  const targets = rows || [];
  console.log(
    `Found ${targets.length} linked staff_telegram row(s) missing telegram_username${dryRun ? " (dry run)" : ""}.`,
  );

  let updatedCount = 0;
  let noUsernameCount = 0;
  let failedCount = 0;

  for (const row of targets) {
    const chatId = String(row.telegram_chat_id).trim();
    if (!chatId) {
      noUsernameCount += 1;
      continue;
    }

    try {
      const url = `https://api.telegram.org/bot${botToken}/getChat?chat_id=${encodeURIComponent(chatId)}`;
      const res = await fetch(url);
      const payload = await res.json().catch(() => null);

      if (!res.ok || !payload?.ok) {
        failedCount += 1;
        console.warn(
          `[FAIL] staff_id=${row.staff_id}: Telegram getChat failed (${payload?.description || `HTTP ${res.status}`})`,
        );
        continue;
      }

      const username = normalizeUsername(payload?.result?.username);
      if (!username) {
        noUsernameCount += 1;
        console.log(`[SKIP] staff_id=${row.staff_id}: no public @username set`);
        continue;
      }

      if (dryRun) {
        updatedCount += 1;
        console.log(`[DRY-RUN] staff_id=${row.staff_id}: would set @${username}`);
        continue;
      }

      const { error: updateError } = await supabase
        .from("staff_telegram")
        .update({
          telegram_username: username,
          updated_at: new Date().toISOString(),
        })
        .eq("staff_id", row.staff_id);

      if (updateError) {
        failedCount += 1;
        console.warn(`[FAIL] staff_id=${row.staff_id}: DB update failed (${updateError.message})`);
        continue;
      }

      updatedCount += 1;
      console.log(`[OK] staff_id=${row.staff_id}: updated @${username}`);
    } catch (err) {
      failedCount += 1;
      console.warn(`[FAIL] staff_id=${row.staff_id}: ${err?.message || "unexpected error"}`);
    }
  }

  console.log(
    `\nSummary: ${targets.length} checked, ${updatedCount} ${dryRun ? "would update" : "updated"}, ${noUsernameCount} without @username, ${failedCount} failed.`,
  );
}

main().catch((err) => {
  console.error("Backfill failed:", err?.message || err);
  process.exit(1);
});
