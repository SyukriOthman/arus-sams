import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { getCaller, staffChangeError } from "../_shared/staffAccess.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders, status: 200 })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    })

    const {
      userId,
      fullName,
      role,
      icNumber,
      schoolId
    } = await req.json()

    if (!userId) {
      return new Response(
        JSON.stringify({ error: "User ID is required" }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    // Only the Ministry, or a Headmaster for their own school
    const caller = await getCaller(req, supabaseAdmin)
    const { data: existing, error: existingError } = await supabaseAdmin
      .from('staff')
      .select('role, school_id')
      .eq('id', userId)
      .maybeSingle()
    if (existingError) throw existingError
    const denied = staffChangeError(caller, { role, school_id: schoolId ?? null }, existing)
    if (denied) {
      return new Response(
        JSON.stringify({ error: denied }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
      )
    }

    // Update the public.staff profile (Zero Trust: No password handling here!)
    const updatePayload: any = {
      full_name: fullName,
      role: role,
      ic_number: icNumber,
      school_id: schoolId,
    }

    const { error: updateError } = await supabaseAdmin
      .from('staff')
      .update(updatePayload)
      .eq('id', userId)

    if (updateError) {
      return new Response(
        JSON.stringify({ error: `Profile update failed: ${updateError.message}` }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    return new Response(
      JSON.stringify({ message: 'User updated successfully!' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )

  } catch (error: any) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    )
  }
})