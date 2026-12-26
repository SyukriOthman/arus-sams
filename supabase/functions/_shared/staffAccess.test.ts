import test from 'node:test'
import assert from 'node:assert/strict'
import { getCaller, staffChangeError } from './staffAccess.ts'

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
