import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminKey } from "../_shared/adminKey.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = adminKey((name) => Deno.env.get(name));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

  const { otp_code, new_password } = await req.json();
  const normalizedOtp = String(otp_code ?? "").trim();
  const normalizedPassword = String(new_password ?? "");

  if (!/^\d{6}$/.test(normalizedOtp) || normalizedPassword.length < 8) {
    return new Response(
      JSON.stringify({ error: "Valid 6-digit code and password (min 8 chars) are required." }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const { data: tgRow, error: tgErr } = await admin
    .from("staff_telegram")
    .select("staff_id, otp_code, otp_expires_at, telegram_chat_id")
    .eq("staff_id", userData.user.id)
    .maybeSingle();

  if (tgErr || !tgRow || !tgRow.telegram_chat_id) {
    return new Response(JSON.stringify({ error: "Telegram link not found." }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const isExpired =
    !tgRow.otp_expires_at || new Date(tgRow.otp_expires_at).getTime() < Date.now();

  if (tgRow.otp_code !== normalizedOtp || isExpired) {
    return new Response(
      JSON.stringify({ error: "Invalid or expired verification code. Click Resend Code." }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const { error: pwErr } = await admin.auth.admin.updateUserById(userData.user.id, {
    password: normalizedPassword,
  });

  if (pwErr) {
    return new Response(JSON.stringify({ error: pwErr.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { error: tgClearErr } = await admin
    .from("staff_telegram")
    .update({
      telegram_link_token: null,
      otp_code: null,
      otp_expires_at: null,
      otp_sent_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("staff_id", tgRow.staff_id);

  if (tgClearErr) {
    return new Response(
      JSON.stringify({ error: `Password updated, but failed to clear Telegram OTP state: ${tgClearErr.message}` }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const { error: updateErr } = await admin
    .from("staff")
    .update({
      must_change_password: false,
    })
    .eq("id", tgRow.staff_id);

  if (updateErr) {
    return new Response(
      JSON.stringify({ error: `Password updated, but failed to finalize activation: ${updateErr.message}` }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});