// Who may create, edit, or delete staff accounts. Shared by create-staff-user, update-staff-user, and delete-staff-user,
// which use the admin key and so skip the database rules. Same limits as the "Superadmins and headmasters ..." rules on public.staff.
// Test: node --experimental-strip-types --test supabase/functions/_shared/staffAccess.test.ts

export type StaffRow = { id?: string | null; role: string | null; school_id: string | null }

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

/** HTTP status and reason a delete request is refused, or null when it is allowed. */
export function staffDeleteError(
  caller: StaffRow | null,
  target: StaffRow | null
): { status: 400 | 403 | 404; error: string } | null {
  if (!caller || (caller.role !== 'superadmin' && caller.role !== 'headmaster')) {
    return { status: 403, error: 'Only the Ministry or a Headmaster can delete staff accounts.' }
  }
  if (!target) {
    return { status: 404, error: 'Staff account not found.' }
  }
  if (
    caller.role === 'headmaster' &&
    (!caller.school_id || target.school_id !== caller.school_id || target.role === 'superadmin')
  ) {
    return { status: 403, error: 'A Headmaster can only delete staff of their own school.' }
  }
  if (caller.id && target.id && target.id === caller.id) {
    return { status: 400, error: 'You cannot delete your own account.' }
  }
  return null
}

/** HTTP status and reason a flood-alert verification/dispatch request is refused, or null when allowed. */
export function floodAlertDispatchError(
  caller: StaffRow | null,
  alertSchoolId: string | null
): { status: 403; error: string } | null {
  if (
    !caller ||
    (caller.role !== 'headmaster' &&
      caller.role !== 'asset_teacher' &&
      caller.role !== 'superadmin')
  ) {
    return { status: 403, error: 'Only a Headmaster, Asset Teacher, or Ministry admin can verify or dispatch flood alerts.' }
  }
  if (
    (caller.role === 'headmaster' || caller.role === 'asset_teacher') &&
    (!caller.school_id || alertSchoolId !== caller.school_id)
  ) {
    return { status: 403, error: 'You can only verify flood alerts for your own school.' }
  }
  return null
}

/**
 * Deletes the login first, then the staff profile, so a failure never leaves a login without a profile.
 * Assets and move requests keep the ID of who requested or approved them, and the database refuses to delete such a
 * login. Then it is soft deleted: it can never sign in again, and the email can be used for a new account.
 */
export async function deleteStaffAccount(supabaseAdmin: any, userId: string): Promise<void> {
  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId)
  // 404: the login is already gone, so only the profile is left.
  if (error && error.status !== 404) {
    const { error: softError } = await supabaseAdmin.auth.admin.deleteUser(userId, true)
    if (softError) throw softError
  }
  const { error: staffError } = await supabaseAdmin.from('staff').delete().eq('id', userId)
  if (staffError) throw staffError
}

/** The staff row of the signed-in user, or null. The public anon key alone is not a user. */
export async function getCaller(req: Request, supabaseAdmin: any): Promise<StaffRow | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (error || !data?.user) return null
  const { data: staff, error: staffError } = await supabaseAdmin
    .from('staff')
    .select('id, role, school_id')
    .eq('id', data.user.id)
    .maybeSingle()
  if (staffError) throw staffError
  return staff
}
