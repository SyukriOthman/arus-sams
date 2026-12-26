// Who may create or edit staff accounts. Shared by create-staff-user and update-staff-user, which use the admin key
// and so skip the database rules. Same limits as the "Superadmins and headmasters ..." rules on public.staff.
// Test: node --experimental-strip-types --test supabase/functions/_shared/staffAccess.test.ts

export type StaffRow = { role: string | null; school_id: string | null }

const SCHOOL_ROLES = ['headmaster', 'asset_teacher', 'standard_teacher']

/** The reason the request is refused, or null when it is allowed. `existing` is the account being edited. */
export function staffChangeError(caller: StaffRow | null, next: StaffRow, existing?: StaffRow | null): string | null {
  if (caller?.role !== 'superadmin' && caller?.role !== 'headmaster') {
    return 'Only the Ministry or a Headmaster can manage staff accounts.'
  }
  if (existing === null) return 'Staff account not found.'

  if (caller.role === 'superadmin') {
    if (next.role !== 'superadmin' && !SCHOOL_ROLES.includes(next.role ?? '')) return 'Choose a valid role.'
    return null
  }

  if (!SCHOOL_ROLES.includes(next.role ?? '')) return 'A Headmaster can only give school roles.'
  if (!caller.school_id || next.school_id !== caller.school_id) return 'A Headmaster can only manage staff of their own school.'
  if (existing && (existing.school_id !== caller.school_id || existing.role === 'superadmin')) {
    return 'A Headmaster can only manage staff of their own school.'
  }
  return null
}

/** The staff row of the signed-in user, or null. The public anon key alone is not a user. */
export async function getCaller(req: Request, supabaseAdmin: any): Promise<StaffRow | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (error || !data?.user) return null
  const { data: staff, error: staffError } = await supabaseAdmin
    .from('staff')
    .select('role, school_id')
    .eq('id', data.user.id)
    .maybeSingle()
  if (staffError) throw staffError
  return staff
}
