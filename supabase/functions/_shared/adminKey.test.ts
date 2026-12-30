import test from 'node:test'
import assert from 'node:assert/strict'
import { adminKey, isAuthorizedServiceRequest } from './adminKey.ts'

const read = (values: Record<string, string>) => adminKey((name) => values[name])

test('uses the new default secret key', () => {
  assert.equal(read({ SUPABASE_SECRET_KEYS: '{"other":"b","default":"a"}', SUPABASE_SERVICE_ROLE_KEY: 'old' }), 'a')
})

test('uses another secret key when none is named default', () => {
  assert.equal(read({ SUPABASE_SECRET_KEYS: '{"arus":"b"}', SUPABASE_SERVICE_ROLE_KEY: 'old' }), 'b')
})

test('falls back to the old key when the new ones are missing, empty or broken', () => {
  for (const value of ['', '{}', 'null', 'not json']) {
    assert.equal(read({ SUPABASE_SECRET_KEYS: value, SUPABASE_SERVICE_ROLE_KEY: 'old' }), 'old')
  }
  assert.equal(read({ SUPABASE_SERVICE_ROLE_KEY: 'old' }), 'old')
})

test('isAuthorizedServiceRequest validates service keys and shared secret headers', () => {
  const env = (name: string) =>
    ({
      SUPABASE_SECRET_KEYS: '{"default":"sec-new","backup":"sec-alt"}',
      SUPABASE_SERVICE_ROLE_KEY: 'sec-legacy',
      FLOOD_ALERT_INTERNAL_SECRET: 'shared-123',
    })[name]

  const req = (headers: Record<string, string> = {}) => new Request('http://x', { headers })

  assert.equal(isAuthorizedServiceRequest(req({ Authorization: 'Bearer sec-new' }), env), true)
  assert.equal(isAuthorizedServiceRequest(req({ Authorization: 'Bearer sec-alt' }), env), true)
  assert.equal(isAuthorizedServiceRequest(req({ Authorization: 'Bearer sec-legacy' }), env), true)
  assert.equal(isAuthorizedServiceRequest(req({ 'x-internal-secret': 'shared-123' }), env), true)

  assert.equal(isAuthorizedServiceRequest(req(), env), false)
  assert.equal(isAuthorizedServiceRequest(req({ Authorization: 'Bearer anon-key' }), env), false)
  assert.equal(isAuthorizedServiceRequest(req({ 'x-internal-secret': 'wrong' }), env), false)
  assert.equal(isAuthorizedServiceRequest(req({ Authorization: 'Bearer sec-new' }), () => undefined), false)
})
