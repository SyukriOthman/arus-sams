import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminKey } from "../_shared/adminKey.ts";

const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = adminKey((name) => Deno.env.get(name));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function generateOtp(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { data: userData, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !userData?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { data: tgRow, error: tgErr } = await admin
    .from("staff_telegram")
    .select("staff_id, telegram_chat_id, otp_sent_at")
    .eq("staff_id", userData.user.id)
    .maybeSingle();

  if (tgErr || !tgRow?.telegram_chat_id) {
    return new Response(
      JSON.stringify({ error: "Telegram is not linked yet. Scan the QR code first." }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  if (tgRow.otp_sent_at) {
    const elapsedMs = Date.now() - new Date(tgRow.otp_sent_at).getTime();
    if (elapsedMs < 60_000) {
      const waitSec = Math.ceil((60_000 - elapsedMs) / 1000);
      return new Response(
        JSON.stringify({ error: `Please wait ${waitSec}s before resending.` }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
  }

  const otpCode = generateOtp();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

  const { error: updateErr } = await admin
    .from("staff_telegram")
    .update({
      otp_code: otpCode,
      otp_expires_at: expiresAt,
      otp_sent_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .eq("staff_id", tgRow.staff_id);

  if (updateErr) {
    return new Response(
      JSON.stringify({ error: `Failed to save verification code: ${updateErr.message}` }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: tgRow.telegram_chat_id,
      text: `*Arus-SAMS New Verification Code*\n\nYour new 6-digit code is:\n\`${otpCode}\`\n\nExpires in *15 minutes*.`,
      parse_mode: "Markdown",
    }),
  });

  if (!tgRes.ok) {
    const tgText = await tgRes.text().catch(() => "");
    return new Response(
      JSON.stringify({ error: tgText || "Failed to send verification code via Telegram." }),
      { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  return new Response(JSON.stringify({ ok: true, expires_at: expiresAt }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});