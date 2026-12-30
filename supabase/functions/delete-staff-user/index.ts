import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminKey } from "../_shared/adminKey.ts";
import { deleteStaffAccount, staffDeleteError } from "../_shared/staffAccess.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabaseServiceKey = adminKey((name) => Deno.env.get(name));

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // 1. Authenticate caller via bearer token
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

    const callerAuthUserId = userData.user.id;

    // 2. Parse and validate request body
    let body: { staff_id?: unknown };
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    const staffId = typeof body?.staff_id === "string" ? body.staff_id.trim() : "";
    if (!UUID_REGEX.test(staffId)) {
      return jsonResponse({ error: "A valid staff_id (UUID) is required." }, 400);
    }

    // 3. Verify caller role (public.staff.id === auth.users.id)
    const { data: caller, error: callerError } = await supabaseAdmin
      .from("staff")
      .select("id, role, school_id")
      .eq("id", callerAuthUserId)
      .maybeSingle();

    if (callerError) throw callerError;

    if (!caller || (caller.role !== "headmaster" && caller.role !== "superadmin")) {
      return jsonResponse(
        { error: "Only the Ministry or a Headmaster can delete staff accounts." },
        403
      );
    }

    // 4. Fetch target staff record (public.staff.id === auth.users.id)
    const { data: target, error: targetError } = await supabaseAdmin
      .from("staff")
      .select("id, school_id, role")
      .eq("id", staffId)
      .maybeSingle();

    if (targetError) throw targetError;

    const denied = staffDeleteError({ ...caller, id: caller.id ?? callerAuthUserId }, target);
    if (denied) {
      return jsonResponse({ error: denied.error }, denied.status);
    }

    const targetAuthUserId = target!.id;
    if (targetAuthUserId === callerAuthUserId) {
      return jsonResponse({ error: "You cannot delete your own account." }, 400);
    }

    // 5. Delete the login first (disabled instead when asset history needs it), then the staff profile
    await deleteStaffAccount(supabaseAdmin, targetAuthUserId);

    return jsonResponse(
      {
        ok: true,
        deleted_staff_id: target!.id,
        deleted_auth_user_id: targetAuthUserId,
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
