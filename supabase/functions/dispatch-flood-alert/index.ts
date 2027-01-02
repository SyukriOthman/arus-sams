import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminKey, isAuthorizedServiceRequest } from "../_shared/adminKey.ts";
import { floodAlertDispatchError } from "../_shared/staffAccess.ts";
import {
  UUID_REGEX,
  executeFloodAlertAction,
  notifyHeadmastersForPendingAlert,
  resolveAlertEscalation,
  resolveSimulatedAlertPolicy,
} from "../_shared/floodAlertActions.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-internal-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DEFAULT_DEMO_STATION_ID = "SIM-BATU-KAWA";

const SIMULATED_TIERS: Record<
  "alert" | "warning" | "danger",
  { water_level_m: number; threshold_m: number }
> = {
  alert: { water_level_m: 3.65, threshold_m: 3.5 },
  warning: { water_level_m: 4.15, threshold_m: 4.0 },
  danger: { water_level_m: 4.85, threshold_m: 4.5 },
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

    // Parse JSON body once
    let body: {
      mode?: unknown;
      alert_id?: unknown;
      school_id?: unknown;
      station_id?: unknown;
      tier?: unknown;
      action?: unknown;
      note?: unknown;
    };
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    // -------------------------------------------------------------------------
    // Branch A: Service-authenticated Headmaster Verification Ping
    // -------------------------------------------------------------------------
    if (body?.mode === "notify_headmaster") {
      if (!isAuthorizedServiceRequest(req, getEnv)) {
        return jsonResponse({ error: "Unauthorized" }, 401);
      }

      const alertId =
        typeof body?.alert_id === "string" ? body.alert_id.trim() : "";
      if (!UUID_REGEX.test(alertId)) {
        return jsonResponse(
          { error: "A valid alert_id (UUID) is required." },
          400
        );
      }

      const { data: alert, error: alertError } = await supabaseAdmin
        .from("flood_alerts")
        .select(
          "id, school_id, status, tier, station_id, station_name, water_level_m, threshold_m, message, created_at"
        )
        .eq("id", alertId)
        .maybeSingle();

      if (alertError) throw alertError;
      if (!alert) {
        return jsonResponse({ error: "Flood alert not found." }, 404);
      }
      if (alert.status !== "pending_verification") {
        return jsonResponse(
          { error: `Flood alert is already ${alert.status}.` },
          409
        );
      }

      if (!botToken) {
        return jsonResponse(
          { error: "TELEGRAM_BOT_TOKEN is not configured." },
          500
        );
      }

      const escalation = await resolveAlertEscalation(supabaseAdmin, {
        schoolId: alert.school_id,
        stationId: alert.station_id,
        tier: alert.tier,
        currentAlertId: alert.id,
      });

      if (!escalation.requiresVerification) {
        const result = await executeFloodAlertAction({
          supabaseAdmin,
          botToken,
          alert,
          caller: null,
          verifiedBy: escalation.carriedVerifiedBy ?? null,
          action: "broadcast",
        });

        if (!result.ok) {
          return jsonResponse({ error: result.error }, result.status);
        }

        return jsonResponse(
          {
            ok: true,
            mode: "notify_headmaster",
            status: "broadcast",
            auto_broadcast: true,
            escalation_reason: escalation.reason,
            sent_count: result.status === "broadcast" ? result.sent_count : 0,
            failed_count:
              result.status === "broadcast" ? result.failed_count : 0,
            evacuation_plan:
              result.status === "broadcast" ? result.evacuation_plan : null,
            notified_count: 0,
          },
          200
        );
      }

      const { notifiedCount, failedCount } =
        await notifyHeadmastersForPendingAlert(supabaseAdmin, botToken, alert);

      // Do not write alert_deliveries rows or change flood_alerts.status for verification pings.
      return jsonResponse(
        {
          ok: true,
          mode: "notify_headmaster",
          status: "pending_verification",
          auto_broadcast: false,
          escalation_reason: escalation.reason,
          notified_count: notifiedCount,
          failed_count: failedCount,
        },
        200
      );
    }

    // -------------------------------------------------------------------------
    // Branch B: User-authenticated Headmaster / Superadmin Actions
    // -------------------------------------------------------------------------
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

    const callerId = userData.user.id;
    const action = typeof body?.action === "string" ? body.action.trim() : "";

    if (
      action !== "broadcast" &&
      action !== "dismiss" &&
      action !== "simulate" &&
      action !== "reset_demo"
    ) {
      return jsonResponse(
        {
          error:
            'action must be "broadcast", "dismiss", "simulate", or "reset_demo".',
        },
        400
      );
    }

    // Verify caller role (public.staff.id === auth.users.id)
    const { data: caller, error: callerError } = await supabaseAdmin
      .from("staff")
      .select("id, role, school_id, full_name")
      .eq("id", callerId)
      .maybeSingle();

    if (callerError) throw callerError;

    if (
      !caller ||
      (caller.role !== "headmaster" &&
        caller.role !== "asset_teacher" &&
        caller.role !== "superadmin")
    ) {
      return jsonResponse(
        {
          error:
            "Only a Headmaster, Asset Teacher, or Ministry admin can verify or dispatch flood alerts.",
        },
        403
      );
    }

    // Reset simulated demo alerts for a school + demo station so escalation starts clean
    if (action === "reset_demo") {
      const targetSchoolId =
        typeof body?.school_id === "string" ? body.school_id.trim() : "";
      if (!UUID_REGEX.test(targetSchoolId)) {
        return jsonResponse(
          { error: "A valid school_id (UUID) is required." },
          400
        );
      }

      const resetDenied = floodAlertDispatchError(caller, targetSchoolId);
      if (resetDenied) {
        return jsonResponse({ error: resetDenied.error }, resetDenied.status);
      }

      const requestedStationId =
        typeof body?.station_id === "string" ? body.station_id.trim() : "";
      const stationIdsToReset = requestedStationId
        ? [requestedStationId]
        : [DEFAULT_DEMO_STATION_ID, "TEST-DEMO"];

      const nowIso = new Date().toISOString();
      let { data: resetRows, error: resetError } = await supabaseAdmin
        .from("flood_alerts")
        .update({
          status: "dismissed",
          verified_by: caller.id,
          verified_by_role: caller.role,
          verified_at: nowIso,
        })
        .eq("school_id", targetSchoolId)
        .in("station_id", stationIdsToReset)
        .in("status", ["pending_verification", "broadcast"])
        .select("id");

      if (
        resetError &&
        (resetError.code === "42703" || resetError.code === "PGRST204")
      ) {
        ({ data: resetRows, error: resetError } = await supabaseAdmin
          .from("flood_alerts")
          .update({
            status: "dismissed",
            verified_by: caller.id,
            verified_at: nowIso,
          })
          .eq("school_id", targetSchoolId)
          .in("station_id", stationIdsToReset)
          .in("status", ["pending_verification", "broadcast"])
          .select("id"));
      }

      if (resetError) throw resetError;

      // Cancel active evacuation orders unless a non-simulated broadcast alert exists in the last 12h
      let clearedEvacuationOrders = 0;
      const twelveHoursAgoIso = new Date(
        Date.now() - 12 * 60 * 60 * 1000
      ).toISOString();
      const { data: recentBroadcasts, error: recentBroadcastsError } =
        await supabaseAdmin
          .from("flood_alerts")
          .select("id, station_id")
          .eq("school_id", targetSchoolId)
          .eq("status", "broadcast")
          .gte("created_at", twelveHoursAgoIso);

      const hasRealActiveBroadcast =
        !recentBroadcastsError &&
        Array.isArray(recentBroadcasts) &&
        recentBroadcasts.some(
          (row) => !stationIdsToReset.includes(String(row.station_id ?? ""))
        );

      if (!hasRealActiveBroadcast) {
        const { data: cancelledOrders, error: cancelOrdersError } =
          await supabaseAdmin
            .from("evacuation_orders")
            .update({
              status: "cancelled",
              handled_by_name: "Demo Reset",
              updated_at: nowIso,
            })
            .eq("school_id", targetSchoolId)
            .in("status", ["pending", "in_progress"])
            .select("order_id");

        if (!cancelOrdersError && Array.isArray(cancelledOrders)) {
          clearedEvacuationOrders = cancelledOrders.length;
        }
      }

      return jsonResponse(
        {
          ok: true,
          action: "reset_demo",
          station_id: stationIdsToReset[0],
          reset_count: resetRows?.length ?? 0,
          cleared_evacuation_orders: clearedEvacuationOrders,
        },
        200
      );
    }

    // Simulate test alert flow (for live viva demos & testing)
    if (action === "simulate") {
      const targetSchoolId =
        typeof body?.school_id === "string" ? body.school_id.trim() : "";
      if (!UUID_REGEX.test(targetSchoolId)) {
        return jsonResponse(
          { error: "A valid school_id (UUID) is required." },
          400
        );
      }

      const simDenied = floodAlertDispatchError(caller, targetSchoolId);
      if (simDenied) {
        return jsonResponse({ error: simDenied.error }, simDenied.status);
      }

      const demoStationId =
        typeof body?.station_id === "string" && body.station_id.trim()
          ? body.station_id.trim()
          : DEFAULT_DEMO_STATION_ID;

      const rawTier =
        body?.tier === undefined || body?.tier === null || body?.tier === ""
          ? "danger"
          : typeof body.tier === "string"
          ? body.tier.trim().toLowerCase()
          : "";

      if (
        rawTier !== "alert" &&
        rawTier !== "warning" &&
        rawTier !== "danger"
      ) {
        return jsonResponse(
          { error: 'tier must be "alert", "warning", or "danger".' },
          400
        );
      }

      if (!botToken) {
        return jsonResponse(
          { error: "TELEGRAM_BOT_TOKEN is not configured." },
          500
        );
      }

      const preset = SIMULATED_TIERS[rawTier];
      const simPolicy = resolveSimulatedAlertPolicy();

      const { data: insertedAlert, error: insertAlertError } =
        await supabaseAdmin
          .from("flood_alerts")
          .insert({
            school_id: targetSchoolId,
            status: simPolicy.status,
            tier: rawTier,
            station_id: demoStationId,
            station_name: "Batu Kawa (Simulated)",
            water_level_m: preset.water_level_m,
            threshold_m: preset.threshold_m,
            message: "SIMULATED TEST: Manual demo trigger from Arus-SAMS.",
          })
          .select(
            "id, school_id, status, tier, station_id, station_name, water_level_m, threshold_m, message, created_at"
          )
          .single();

      if (insertAlertError) throw insertAlertError;

      const { notifiedCount, failedCount } =
        await notifyHeadmastersForPendingAlert(
          supabaseAdmin,
          botToken,
          insertedAlert
        );

      return jsonResponse(
        {
          ok: true,
          action: "simulate",
          alert_id: insertedAlert.id,
          station_id: demoStationId,
          status: simPolicy.status,
          auto_broadcast: simPolicy.autoBroadcast,
          escalation_reason: simPolicy.reason,
          notified_count: notifiedCount,
          failed_count: failedCount,
        },
        200
      );
    }

    const alertId =
      typeof body?.alert_id === "string" ? body.alert_id.trim() : "";
    if (!UUID_REGEX.test(alertId)) {
      return jsonResponse({ error: "A valid alert_id (UUID) is required." }, 400);
    }

    if (
      body.note !== undefined &&
      body.note !== null &&
      typeof body.note !== "string"
    ) {
      return jsonResponse({ error: "note must be a string." }, 400);
    }
    const trimmedNote = typeof body.note === "string" ? body.note.trim() : "";

    // Fetch flood alert and enforce tenant isolation + pending status
    const { data: alert, error: alertError } = await supabaseAdmin
      .from("flood_alerts")
      .select(
        "id, school_id, status, tier, station_id, station_name, water_level_m, threshold_m, message, created_at"
      )
      .eq("id", alertId)
      .maybeSingle();

    if (alertError) throw alertError;

    if (!alert) {
      return jsonResponse({ error: "Flood alert not found." }, 404);
    }

    const denied = floodAlertDispatchError(caller, alert.school_id);
    if (denied) {
      return jsonResponse({ error: denied.error }, denied.status);
    }

    if (alert.status !== "pending_verification") {
      return jsonResponse(
        { error: `Flood alert is already ${alert.status}.` },
        409
      );
    }

    const result = await executeFloodAlertAction({
      supabaseAdmin,
      botToken,
      alert,
      caller,
      action,
      note: trimmedNote,
    });

    if (!result.ok) {
      return jsonResponse({ error: result.error }, result.status);
    }

    if (result.status === "dismissed") {
      return jsonResponse({ ok: true, status: "dismissed" }, 200);
    }

    return jsonResponse(
      {
        ok: true,
        status: "broadcast",
        sent_count: result.sent_count,
        failed_count: result.failed_count,
        evacuation_plan: result.evacuation_plan,
      },
      200
    );
  } catch (error: any) {
    return jsonResponse(
      { error: error?.message || "Unexpected server error." },
      500
    );
  }
});
