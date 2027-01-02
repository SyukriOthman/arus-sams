import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteStaffAccount, getCaller, staffChangeError, staffDeleteError, floodAlertDispatchError } from './staffAccess.ts'

const ministry = { role: 'superadmin', school_id: null }
const head = { role: 'headmaster', school_id: 'A' }
const teacher = { role: 'standard_teacher', school_id: 'A' }

test('strangers and teachers are refused', () => {
  for (const caller of [null, teacher, { role: 'asset_teacher', school_id: 'A' }, { role: null, school_id: null }]) {
    assert.match(staffChangeError(caller, teacher) ?? '', /Only the Ministry or a Headmaster/)
  }
})

test('the Ministry can give any valid role', () => {
  assert.equal(staffChangeError(ministry, ministry), null)
  assert.equal(staffChangeError(ministry, { role: 'headmaster', school_id: 'B' }, teacher), null)
  assert.match(staffChangeError(ministry, { role: 'boss', school_id: 'A' }) ?? '', /valid role/)
})

test('a Headmaster manages only their own school and never the Ministry', () => {
  assert.equal(staffChangeError(head, teacher), null)
  assert.equal(staffChangeError(head, teacher, teacher), null)
  assert.ok(staffChangeError(head, { role: 'superadmin', school_id: 'A' }))
  assert.ok(staffChangeError(head, { ...teacher, school_id: 'B' }))
  assert.ok(staffChangeError(head, teacher, { ...teacher, school_id: 'B' }))
  assert.ok(staffChangeError(head, teacher, ministry))
  assert.ok(staffChangeError({ role: 'headmaster', school_id: null }, { ...teacher, school_id: null }))
})

test('editing an account that does not exist is refused', () => {
  assert.match(staffChangeError(ministry, teacher, null) ?? '', /not found/)
})

test('the caller is the signed-in user, not the anon key', async () => {
  const admin = {
    auth: { getUser: async (t: string) => (t === 'good' ? { data: { user: { id: '1' } } } : { data: { user: null }, error: {} }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: head, error: null }) }) }) }),
  }
  const req = (auth?: string) => new Request('http://x', { headers: auth ? { Authorization: auth } : {} })
  assert.deepEqual(await getCaller(req('Bearer good'), admin), head)
  assert.equal(await getCaller(req('Bearer anon'), admin), null)
  assert.equal(await getCaller(req(), admin), null)
})

test('staffDeleteError enforces role, existence, tenant isolation, and self-deletion', () => {
  const adminCaller = { id: 'admin-1', role: 'superadmin', school_id: null }
  const headCaller = { id: 'head-1', role: 'headmaster', school_id: 'A' }
  const teacherSame = { id: 'teach-1', role: 'standard_teacher', school_id: 'A' }
  const teacherOther = { id: 'teach-2', role: 'standard_teacher', school_id: 'B' }

  // Unauthenticated and non-admin callers refused with 403
  for (const caller of [null, teacherSame, { id: 'asset-1', role: 'asset_teacher', school_id: 'A' }]) {
    assert.equal(staffDeleteError(caller, teacherSame)?.status, 403)
  }

  // Missing target returns 404
  assert.equal(staffDeleteError(adminCaller, null)?.status, 404)
  assert.equal(staffDeleteError(headCaller, null)?.status, 404)

  // Headmaster tenant isolation and cannot delete superadmin
  assert.equal(staffDeleteError(headCaller, teacherOther)?.status, 403)
  assert.equal(staffDeleteError(headCaller, adminCaller)?.status, 403)
  assert.equal(staffDeleteError({ id: 'head-2', role: 'headmaster', school_id: null }, teacherSame)?.status, 403)

  // Self-deletion blocked with 400
  assert.equal(staffDeleteError(headCaller, headCaller)?.status, 400)
  assert.equal(staffDeleteError(adminCaller, adminCaller)?.status, 400)

  // Valid deletions allowed
  assert.equal(staffDeleteError(adminCaller, teacherOther), null)
  assert.equal(staffDeleteError(headCaller, teacherSame), null)
})

test('floodAlertDispatchError enforces role and school ownership', () => {
  const adminCaller = { id: 'admin-1', role: 'superadmin', school_id: null }
  const headCaller = { id: 'head-1', role: 'headmaster', school_id: 'A' }
  const assetCaller = { id: 'asset-1', role: 'asset_teacher', school_id: 'A' }
  const teacherCaller = { id: 'teach-1', role: 'standard_teacher', school_id: 'A' }

  for (const caller of [null, teacherCaller]) {
    assert.equal(floodAlertDispatchError(caller, 'A')?.status, 403)
  }

  assert.equal(floodAlertDispatchError(headCaller, 'B')?.status, 403)
  assert.equal(floodAlertDispatchError({ id: 'head-2', role: 'headmaster', school_id: null }, 'A')?.status, 403)
  assert.equal(floodAlertDispatchError(assetCaller, 'B')?.status, 403)
  assert.equal(floodAlertDispatchError({ id: 'asset-2', role: 'asset_teacher', school_id: null }, 'A')?.status, 403)

  assert.equal(floodAlertDispatchError(headCaller, 'A'), null)
  assert.equal(floodAlertDispatchError(assetCaller, 'A'), null)
  assert.equal(floodAlertDispatchError(adminCaller, 'A'), null)
  assert.equal(floodAlertDispatchError(adminCaller, 'B'), null)
})

/** A fake admin client that records its calls. `hard` and `soft` are the errors of each kind of login delete. */
function fakeAdmin(errors: { hard?: unknown; soft?: unknown; staff?: unknown } = {}) {
  const calls: string[] = []
  const admin = {
    auth: {
      admin: {
        deleteUser: async (_id: string, soft = false) => {
          calls.push(soft ? 'soft' : 'hard')
          return { error: (soft ? errors.soft : errors.hard) ?? null }
        },
      },
    },
    from: (table: string) => ({
      delete: () => ({ eq: async () => (calls.push(table), { error: errors.staff ?? null }) }),
    }),
  }
  return { admin, calls }
}

test('deleting removes the login first, then the profile', async () => {
  const { admin, calls } = fakeAdmin()
  await deleteStaffAccount(admin, 't')
  assert.deepEqual(calls, ['hard', 'staff'])
})

test('a login with asset history is soft deleted', async () => {
  const { admin, calls } = fakeAdmin({ hard: { status: 500 } })
  await deleteStaffAccount(admin, 't')
  assert.deepEqual(calls, ['hard', 'soft', 'staff'])
})

test('a login that is already gone still removes the profile', async () => {
  const { admin, calls } = fakeAdmin({ hard: { status: 404 } })
  await deleteStaffAccount(admin, 't')
  assert.deepEqual(calls, ['hard', 'staff'])
})

test('the profile stays when the login cannot be deleted', async () => {
  const { admin, calls } = fakeAdmin({ hard: { status: 500 }, soft: new Error('no') })
  await assert.rejects(deleteStaffAccount(admin, 't'))
  assert.deepEqual(calls, ['hard', 'soft'])
})
