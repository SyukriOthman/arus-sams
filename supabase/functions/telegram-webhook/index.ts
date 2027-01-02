import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminKey } from "../_shared/adminKey.ts";
import { formatMalaysiaTimestamp } from "../_shared/notificationTemplate.ts";
import {
  answerTelegramCallbackQuery,
  editTelegramMessage,
  evaluateCallbackGuard,
  executeFloodAlertAction,
  isValidWebhookSecret,
  parseFloodAlertCallbackData,
  sendTelegramMarkdown,
} from "../_shared/floodAlertActions.ts";

const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const WEBHOOK_SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = adminKey((name) => Deno.env.get(name));

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

function generateOtp(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}

function appendStatusLine(
  originalText: string | undefined,
  statusLine: string
): string {
  const base = (originalText ?? "").trim();
  return base ? `${base}\n\n${statusLine}` : statusLine;
}

function normalizeTelegramUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^@+/, "");
  return cleaned || null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const secretHeader = req.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (!isValidWebhookSecret(secretHeader, WEBHOOK_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const update = await req.json();

  // ---------------------------------------------------------------------------
  // 1. Inline keyboard callback_query handler (fa:b:<alert_id> / fa:d:<alert_id>)
  // ---------------------------------------------------------------------------
  if (update?.callback_query) {
    const cb = update.callback_query;
    const callbackQueryId: string = String(cb.id ?? "");
    const callbackData: unknown = cb.data;
    const fromId = cb.from?.id != null ? String(cb.from.id) : null;
    const chatId =
      cb.message?.chat?.id != null ? String(cb.message.chat.id) : null;
    const messageId =
      typeof cb.message?.message_id === "number"
        ? cb.message.message_id
        : null;
    const originalText: string | undefined = cb.message?.text;

    console.log(
      "[telegram-webhook] callback_query received:",
      JSON.stringify({ callback_data: callbackData, from_id: fromId })
    );

    const parsed = parseFloodAlertCallbackData(callbackData);
    if (!parsed) {
      await answerTelegramCallbackQuery(BOT_TOKEN, callbackQueryId);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    try {
      // Require the button presser to match the chat that received the ping.
      let caller = null;
      if (fromId && (!chatId || chatId === fromId)) {
        const { data: tgRow } = await supabase
          .from("staff_telegram")
          .select("staff_id, telegram_chat_id")
          .eq("telegram_chat_id", fromId)
          .maybeSingle();

        if (tgRow?.staff_id) {
          const refreshedUsername = normalizeTelegramUsername(
            cb.from?.username ?? cb.message?.chat?.username
          );
          if (refreshedUsername) {
            try {
              await supabase
                .from("staff_telegram")
                .update({
                  telegram_username: refreshedUsername,
                  updated_at: new Date().toISOString(),
                })
                .eq("staff_id", tgRow.staff_id);
            } catch {
              // Best-effort handle refresh; never block alert verification
            }
          }

          const { data: staffRow } = await supabase
            .from("staff")
            .select("id, role, school_id, full_name")
            .eq("id", tgRow.staff_id)
            .maybeSingle();
          caller = staffRow
            ? { ...staffRow, telegram_chat_id: tgRow.telegram_chat_id }
            : null;
        }
      }

      const { data: alert, error: alertError } = await supabase
        .from("flood_alerts")
        .select(
          "id, school_id, status, tier, station_id, station_name, water_level_m, threshold_m, message, created_at"
        )
        .eq("id", parsed.alertId)
        .maybeSingle();

      if (alertError) throw alertError;

      const guard = evaluateCallbackGuard(caller, alert);
      if (!guard.ok) {
        if (guard.reason === "unauthorized") {
          await answerTelegramCallbackQuery(
            BOT_TOKEN,
            callbackQueryId,
            guard.toast,
            true
          );
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }

        if (guard.reason === "not_found") {
          await answerTelegramCallbackQuery(
            BOT_TOKEN,
            callbackQueryId,
            guard.toast,
            true
          );
          if (chatId && messageId) {
            await editTelegramMessage(
              BOT_TOKEN,
              chatId,
              messageId,
              appendStatusLine(originalText, "ℹ️ Alert no longer exists.")
            );
          }
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }

        // already_handled
        await answerTelegramCallbackQuery(
          BOT_TOKEN,
          callbackQueryId,
          "Already handled"
        );
        if (chatId && messageId) {
          await editTelegramMessage(
            BOT_TOKEN,
            chatId,
            messageId,
            appendStatusLine(
              originalText,
              `ℹ️ Already handled (${guard.status}).`
            )
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      let answered = false;
      const result = await executeFloodAlertAction({
        supabaseAdmin: supabase,
        botToken: BOT_TOKEN,
        alert: alert!,
        caller: caller!,
        action: parsed.action,
        note: "",
        onClaimed: async () => {
          answered = true;
          await answerTelegramCallbackQuery(
            BOT_TOKEN,
            callbackQueryId,
            parsed.action === "broadcast"
              ? "Broadcasting flood alert..."
              : "Alert dismissed."
          );
        },
      });

      console.log(
        "[telegram-webhook] executeFloodAlertAction raw result:",
        JSON.stringify(result)
      );

      if (result.ok && result.status === "broadcast") {
        console.log(
          "[telegram-webhook] evacuation_plan result:",
          JSON.stringify({
            alert_id: alert!.id,
            school_id: alert!.school_id,
            tier: alert!.tier,
            evacuation_plan: result.evacuation_plan,
          })
        );
        if (result.evacuation_plan?.error) {
          console.error(
            "[telegram-webhook] generate_evacuation_plan / ensureEvacuationPlanForAlert error:",
            result.evacuation_plan.error
          );
        }
      } else if (!result.ok && !result.alreadyHandled) {
        console.error(
          "[telegram-webhook] executeFloodAlertAction failed:",
          JSON.stringify({
            alert_id: alert!.id,
            status: result.status,
            error: result.error,
          })
        );
      }

      if (!answered) {
        await answerTelegramCallbackQuery(
          BOT_TOKEN,
          callbackQueryId,
          result.ok
            ? "Done."
            : result.alreadyHandled
            ? "Already handled"
            : "Action failed. Try again.",
          !result.ok && !result.alreadyHandled
        );
      }

      if (!result.ok && result.alreadyHandled) {
        if (chatId && messageId) {
          await editTelegramMessage(
            BOT_TOKEN,
            chatId,
            messageId,
            appendStatusLine(originalText, "ℹ️ Already handled.")
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      if (result.ok && chatId && messageId) {
        const actorName = caller?.full_name || "Headmaster";
        const actedAt = formatMalaysiaTimestamp(new Date().toISOString());
        let statusLine =
          result.status === "broadcast"
            ? `✅ Broadcasted by ${actorName} (${result.sent_count} sent${
                result.failed_count > 0 ? `, ${result.failed_count} failed` : ""
              }) — ${actedAt}`
            : `❌ Dismissed by ${actorName} — ${actedAt}`;

        if (result.status === "broadcast" && result.evacuation_plan) {
          if (result.evacuation_plan.triggered) {
            statusLine += `\n📋 Evacuation list generated (${result.evacuation_plan.order_count} tasks)`;
          } else if (result.evacuation_plan.already_active) {
            statusLine += `\n📋 Evacuation list active (${result.evacuation_plan.order_count} tasks)`;
          }
        }

        await editTelegramMessage(
          BOT_TOKEN,
          chatId,
          messageId,
          appendStatusLine(originalText, statusLine)
        );
      }
    } catch {
      await answerTelegramCallbackQuery(
        BOT_TOKEN,
        callbackQueryId,
        "Something went wrong. Please review in Arus-SAMS.",
        true
      );
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }

  // ---------------------------------------------------------------------------
  // 2. Onboarding /start <token> message handler
  // ---------------------------------------------------------------------------
  const message = update?.message;
  const text: string | undefined = message?.text;
  const chatId = message?.chat?.id ? String(message.chat.id) : null;

  if (!chatId || !text) {
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }

  if (text.startsWith("/start")) {
    const parts = text.trim().split(/\s+/);
    const token = parts[1];

    if (!token) {
      await sendTelegramMarkdown(
        BOT_TOKEN,
        chatId,
        "Welcome to *Arus-SAMS Alert Bot*. Please scan the QR code on your Arus-SAMS activation screen to link your account."
      );
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    const { data: tgRow, error } = await supabase
      .from("staff_telegram")
      .select("staff_id")
      .eq("telegram_link_token", token)
      .maybeSingle();

    if (error || !tgRow?.staff_id) {
      await sendTelegramMarkdown(
        BOT_TOKEN,
        chatId,
        "This activation link is invalid or already used. Please refresh your QR code on the Arus-SAMS activation page."
      );
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    const otpCode = generateOtp();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const telegramUsername = normalizeTelegramUsername(
      message?.from?.username ?? message?.chat?.username
    );

    let { error: updateErr } = await supabase
      .from("staff_telegram")
      .update({
        telegram_chat_id: chatId,
        telegram_username: telegramUsername,
        otp_code: otpCode,
        otp_expires_at: expiresAt,
        otp_sent_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq("staff_id", tgRow.staff_id);

    if (
      updateErr &&
      (updateErr.code === "42703" || updateErr.code === "PGRST204")
    ) {
      ({ error: updateErr } = await supabase
        .from("staff_telegram")
        .update({
          telegram_chat_id: chatId,
          otp_code: otpCode,
          otp_expires_at: expiresAt,
          otp_sent_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq("staff_id", tgRow.staff_id));
    }

    if (updateErr) {
      await sendTelegramMarkdown(
        BOT_TOKEN,
        chatId,
        "Could not complete linking right now. Please try again in a moment."
      );
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    await sendTelegramMarkdown(
      BOT_TOKEN,
      chatId,
      `*Arus-SAMS Account Verification*\n\nYour 6-digit verification code is:\n\`${otpCode}\`\n\nIt expires in *15 minutes*. Enter this code and set your new password on the activation page.`
    );
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200 });
});
