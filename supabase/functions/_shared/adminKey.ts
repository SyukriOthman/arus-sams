// The secret key for the admin client. Supabase gives functions the new keys as JSON, for example {"default":"..."}.
// Falls back to the old service_role key, so the function works before and after the old keys are turned off.
// Test: node --experimental-strip-types --test supabase/functions/_shared/adminKey.test.ts

export function adminKey(env: (name: string) => string | undefined): string {
  try {
    const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}')
    const key = keys?.default ?? Object.values(keys ?? {})[0]
    if (typeof key === 'string' && key) return key
  } catch {
    // Not valid JSON: use the old key below.
  }
  return env('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

/** Collects all configured service/admin keys and optional internal shared secret. */
export function allAdminKeys(env: (name: string) => string | undefined): string[] {
  const result: string[] = []
  const add = (value: unknown) => {
    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (trimmed && !result.includes(trimmed)) result.push(trimmed)
    }
  }

  try {
    const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}')
    if (keys && typeof keys === 'object') {
      for (const value of Object.values(keys)) add(value)
    }
  } catch {
    // Ignore invalid JSON and check remaining env vars below.
  }

  add(env('SUPABASE_SERVICE_ROLE_KEY'))
  add(env('FLOOD_ALERT_INTERNAL_SECRET'))
  return result
}

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const ab = enc.encode(a)
  const bb = enc.encode(b)
  if (ab.length !== bb.length) return false
  let diff = 0
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i]
  }
  return diff === 0
}

/** Checks Bearer token or x-internal-secret against configured service keys / shared secret. */
export function isAuthorizedServiceRequest(
  req: Request,
  env: (name: string) => string | undefined
): boolean {
  const validSecrets = allAdminKeys(env)
  if (validSecrets.length === 0) return false

  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  const internalSecret = (req.headers.get('x-internal-secret') ?? '').trim()

  for (const secret of validSecrets) {
    if (bearer && constantTimeEqual(bearer, secret)) return true
    if (internalSecret && constantTimeEqual(internalSecret, secret)) return true
  }
  return false
}
