import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminKey } from "../_shared/adminKey.ts";
import {
  dispatchDisposalNotification,
  isDisposalNotificationEvent,
} from "../_shared/disposalNotifications.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders, status: 200 });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const getEnv = (name: string) => Deno.env.get(name);
    const supabaseUrl = getEnv("SUPABASE_URL") ?? "";
    const supabaseAnonKey = getEnv("SUPABASE_ANON_KEY") ?? "";
    const supabaseServiceKey = adminKey(getEnv);
    const botToken = getEnv("TELEGRAM_BOT_TOKEN") ?? "";

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const { data: userData, error: authError } = supabaseAnonKey
      ? await createClient(supabaseUrl, supabaseAnonKey, {
          global: { headers: { Authorization: authHeader } },
          auth: { autoRefreshToken: false, persistSession: false },
        }).auth.getUser()
      : await supabaseAdmin.auth.getUser(token);

    if (authError || !userData?.user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    let body: {
      event?: unknown;
      asset_id?: unknown;
      decision?: unknown;
      note?: unknown;
    };
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    if (!isDisposalNotificationEvent(body?.event)) {
      return jsonResponse({ error: "Invalid disposal notification event." }, 400);
    }

    const assetId =
      typeof body?.asset_id === "string" ? body.asset_id.trim() : "";
    if (!assetId) {
      return jsonResponse({ error: "asset_id is required." }, 400);
    }

    const [{ data: caller, error: callerError }, { data: asset, error: assetError }] =
      await Promise.all([
        supabaseAdmin
          .from("staff")
          .select("id, role, school_id, full_name")
          .eq("id", userData.user.id)
          .maybeSingle(),
        supabaseAdmin
          .from("assets")
          .select(
            "asset_id, asset_name, qr_code_id, school_id, location_id, disposal_requested_by",
          )
          .eq("asset_id", assetId)
          .maybeSingle(),
      ]);

    if (callerError) throw callerError;
    if (assetError) throw assetError;
    if (!asset) {
      return jsonResponse({ error: "Asset not found." }, 404);
    }

    const [{ data: schoolRow }, locationRes] = await Promise.all([
      supabaseAdmin
        .from("schools")
        .select("school_name")
        .eq("school_id", asset.school_id)
        .maybeSingle(),
      asset.location_id != null
        ? supabaseAdmin
            .from("locations")
            .select("location_name")
            .eq("location_id", asset.location_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const result = await dispatchDisposalNotification(supabaseAdmin, botToken, {
      caller,
      event: body.event,
      asset,
      schoolName: schoolRow?.school_name ?? "School",
      locationName: locationRes?.data?.location_name ?? "Unassigned",
      decision: typeof body?.decision === "string" ? body.decision : null,
      note: typeof body?.note === "string" ? body.note : null,
    });

    if (!result.ok) {
      return jsonResponse({ error: result.error }, result.status);
    }

    return jsonResponse(result, 200);
  } catch (err: any) {
    console.error("[notify-disposal-event] error:", err);
    return jsonResponse(
      { error: err?.message || "Internal server error." },
      500,
    );
  }
});
