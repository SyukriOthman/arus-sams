import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_CALLBACK_DATA_BYTES,
  buildHeadmasterVerificationKeyboard,
  constantTimeEqual,
  ensureEvacuationPlanForAlert,
  evaluateCallbackGuard,
  evaluateEscalationPolicy,
  executeFloodAlertAction,
  isValidWebhookSecret,
  notifyHeadmastersForPendingAlert,
  parseFloodAlertCallbackData,
  resolveAlertEscalation,
  resolveSimulatedAlertPolicy,
  shouldTriggerEvacuationPlan,
} from './floodAlertActions.ts'

const SAMPLE_UUID = '550e8400-e29b-41d4-a716-446655440000'
const enc = new TextEncoder()

test('buildHeadmasterVerificationKeyboard produces valid <=64 byte callback_data', () => {
  const markup = buildHeadmasterVerificationKeyboard(SAMPLE_UUID)
  assert.equal(markup.inline_keyboard.length, 1)
  assert.equal(markup.inline_keyboard[0].length, 2)

  const [confirmBtn, dismissBtn] = markup.inline_keyboard[0]
  assert.equal(confirmBtn.text, '✅ Confirm & Broadcast')
  assert.equal(confirmBtn.callback_data, `fa:b:${SAMPLE_UUID}`)
  assert.equal(dismissBtn.text, '❌ Dismiss')
  assert.equal(dismissBtn.callback_data, `fa:d:${SAMPLE_UUID}`)

  assert.ok(enc.encode(confirmBtn.callback_data).length <= MAX_CALLBACK_DATA_BYTES)
  assert.ok(enc.encode(dismissBtn.callback_data).length <= MAX_CALLBACK_DATA_BYTES)
})

test('parseFloodAlertCallbackData accepts valid fa:b/fa:d UUIDs and rejects invalid payloads', () => {
  assert.deepEqual(parseFloodAlertCallbackData(`fa:b:${SAMPLE_UUID}`), {
    action: 'broadcast',
    alertId: SAMPLE_UUID,
  })
  assert.deepEqual(parseFloodAlertCallbackData(`fa:d:${SAMPLE_UUID}`), {
    action: 'dismiss',
    alertId: SAMPLE_UUID,
  })

  for (const bad of [
    null,
    undefined,
    123,
    '',
    'fa:x:' + SAMPLE_UUID,
    'fa:b:not-a-uuid',
    'fa:d:12345',
    `fa:b:${SAMPLE_UUID}-extra-padding-to-exceed-sixty-four-bytes-123456789`,
  ]) {
    assert.equal(parseFloodAlertCallbackData(bad), null)
  }
})

test('isValidWebhookSecret checks secret token in constant time', () => {
  assert.equal(isValidWebhookSecret('my-secret-token', 'my-secret-token'), true)
  assert.equal(isValidWebhookSecret('my-secret-tokeN', 'my-secret-token'), false)
  assert.equal(isValidWebhookSecret('short', 'my-secret-token'), false)
  assert.equal(isValidWebhookSecret('', 'my-secret-token'), false)
  assert.equal(isValidWebhookSecret('my-secret-token', ''), false)
  assert.equal(isValidWebhookSecret(null, 'my-secret-token'), false)
  assert.equal(isValidWebhookSecret('my-secret-token', undefined), false)
})

test('evaluateCallbackGuard enforces authorization, missing alerts, and stale statuses', () => {
  const pending = { school_id: 'school-A', status: 'pending_verification' }
  const broadcast = { school_id: 'school-A', status: 'broadcast' }
  const dismissed = { school_id: 'school-A', status: 'dismissed' }

  const headA = { id: 'hm-1', role: 'headmaster', school_id: 'school-A' }
  const headB = { id: 'hm-2', role: 'headmaster', school_id: 'school-B' }
  const admin = { id: 'sa-1', role: 'superadmin', school_id: null }
  const teacher = { id: 't-1', role: 'standard_teacher', school_id: 'school-A' }

  // Missing alert
  assert.equal(evaluateCallbackGuard(headA, null).ok, false)
  const missing = evaluateCallbackGuard(headA, null)
  assert.equal(!missing.ok && missing.reason, 'not_found')

  const assetA = { id: 'a-1', role: 'asset_teacher', school_id: 'school-A' }
  const assetB = { id: 'a-2', role: 'asset_teacher', school_id: 'school-B' }

  // Unauthorized callers
  for (const caller of [null, teacher, headB, assetB]) {
    const res = evaluateCallbackGuard(caller, pending)
    assert.equal(res.ok, false)
    assert.equal(!res.ok && res.reason, 'unauthorized')
  }

  // Already handled / stale alerts
  for (const stale of [broadcast, dismissed]) {
    const res = evaluateCallbackGuard(headA, stale)
    assert.equal(res.ok, false)
    assert.equal(!res.ok && res.reason, 'already_handled')
    assert.equal(!res.ok && res.toast, 'Already handled')
  }

  // Authorized pending alerts
  assert.deepEqual(evaluateCallbackGuard(headA, pending), { ok: true })
  assert.deepEqual(evaluateCallbackGuard(assetA, pending), { ok: true })
  assert.deepEqual(evaluateCallbackGuard(admin, pending), { ok: true })
})

test('evaluateEscalationPolicy handles alert, warning, and danger carry-forward rules', () => {
  const nowMs = Date.parse('2026-12-30T10:00:00.000Z')
  const minsAgo = (m: number) => new Date(nowMs - m * 60_000).toISOString()

  // alert: informational only (no verification)
  assert.deepEqual(evaluateEscalationPolicy('alert', [], { nowMs }), {
    requiresVerification: false,
    reason: 'alert_informational',
  })

  // warning: always requires verification even after confirmed warning
  assert.deepEqual(
    evaluateEscalationPolicy(
      'warning',
      [{ id: 'w-1', tier: 'warning', status: 'broadcast', verified_by: 'hm-1', created_at: minsAgo(30) }],
      { nowMs }
    ),
    {
      requiresVerification: true,
      reason: 'warning_requires_verification',
    }
  )

  // warning -> confirm (broadcast) -> danger: skip verification and carry verified_by
  assert.deepEqual(
    evaluateEscalationPolicy(
      'danger',
      [{ id: 'w-1', tier: 'warning', status: 'broadcast', verified_by: 'hm-1', created_at: minsAgo(30) }],
      { nowMs }
    ),
    {
      requiresVerification: false,
      reason: 'danger_carried_from_confirmed_warning',
      carriedVerifiedBy: 'hm-1',
    }
  )

  // warning -> dismiss -> danger: require verification
  assert.deepEqual(
    evaluateEscalationPolicy(
      'danger',
      [{ id: 'w-2', tier: 'warning', status: 'dismissed', verified_by: 'hm-1', created_at: minsAgo(15) }],
      { nowMs }
    ),
    {
      requiresVerification: true,
      reason: 'danger_requires_verification',
    }
  )

  // confirmed warning followed by later dismissed/cleared event -> require verification
  assert.deepEqual(
    evaluateEscalationPolicy(
      'danger',
      [
        { id: 'w-old', tier: 'warning', status: 'broadcast', verified_by: 'hm-1', created_at: minsAgo(90) },
        { id: 'w-new', tier: 'warning', status: 'dismissed', verified_by: 'hm-1', created_at: minsAgo(10) },
      ],
      { nowMs }
    ),
    {
      requiresVerification: true,
      reason: 'danger_requires_verification',
    }
  )

  // direct danger (no prior warning) -> require verification
  assert.deepEqual(evaluateEscalationPolicy('danger', [], { nowMs }), {
    requiresVerification: true,
    reason: 'danger_requires_verification',
  })

  // confirmed warning outside active flood window -> require verification
  assert.deepEqual(
    evaluateEscalationPolicy(
      'danger',
      [{ id: 'w-exp', tier: 'warning', status: 'broadcast', verified_by: 'hm-1', created_at: minsAgo(13 * 60) }],
      { nowMs, windowHours: 12 }
    ),
    {
      requiresVerification: true,
      reason: 'danger_requires_verification',
    }
  )
})

test('resolveAlertEscalation queries recent history for danger and fails safe on errors', async () => {
  const recentWarning = {
    id: 'w-10',
    tier: 'warning',
    status: 'broadcast',
    verified_by: 'hm-99',
    created_at: new Date().toISOString(),
  }

  let queried = false
  const makeChain = (response: { data: any; error: any }) => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      gte: () => chain,
      order: () => chain,
      limit: async () => response,
    }
    return {
      from: () => {
        queried = true
        return chain
      },
    }
  }

  // alert short-circuits without DB query
  const alertDecision = await resolveAlertEscalation(makeChain({ data: [], error: null }), {
    schoolId: 'school-A',
    stationId: 'ST-1',
    tier: 'alert',
  })
  assert.equal(queried, false)
  assert.equal(alertDecision.requiresVerification, false)

  // danger checks recent history and skips verification when warning confirmed
  const dangerDecision = await resolveAlertEscalation(
    makeChain({ data: [recentWarning], error: null }),
    { schoolId: 'school-A', stationId: 'ST-1', tier: 'danger' }
  )
  assert.equal(queried, true)
  assert.equal(dangerDecision.requiresVerification, false)
  assert.equal(dangerDecision.carriedVerifiedBy, 'hm-99')

  // DB error fails safe to requiring verification
  const errDecision = await resolveAlertEscalation(
    makeChain({ data: null, error: { message: 'db error' } }),
    { schoolId: 'school-A', stationId: 'ST-1', tier: 'danger' }
  )
  assert.equal(errDecision.requiresVerification, true)
})

test('ensureEvacuationPlanForAlert is eligible only for warning/danger and idempotent when active', async () => {
  assert.equal(shouldTriggerEvacuationPlan('alert'), false)
  assert.equal(shouldTriggerEvacuationPlan('warning'), true)
  assert.equal(shouldTriggerEvacuationPlan('danger'), true)

  const makeMockSupabase = ({
    activeCount = 0,
    rpcData = [{ order_id: 'o-1' }, { order_id: 'o-2' }],
    rpcError = null,
  }: {
    activeCount?: number
    rpcData?: any
    rpcError?: any
  }) => {
    let rpcCalls = 0
    let lastRpcArgs: any = null
    return {
      getRpcCalls: () => rpcCalls,
      getLastRpcArgs: () => lastRpcArgs,
      client: {
        from: () => ({
          select: () => ({
            eq: () => ({
              in: async () => ({ count: activeCount, error: null }),
            }),
          }),
        }),
        rpc: async (name: string, args: any) => {
          rpcCalls += 1
          lastRpcArgs = { name, args }
          return { data: rpcData, error: rpcError }
        },
      },
    }
  }

  // Informational alert skips evacuation generation
  const alertMock = makeMockSupabase({})
  const alertRes = await ensureEvacuationPlanForAlert(alertMock.client, {
    id: 'a-1',
    school_id: 'school-A',
    tier: 'alert',
  })
  assert.equal(alertRes.eligible, false)
  assert.equal(alertRes.triggered, false)
  assert.equal(alertMock.getRpcCalls(), 0)

  // Warning with no active orders calls generate_evacuation_plan once
  const warnMock = makeMockSupabase({ activeCount: 0, rpcData: [{ order_id: 'o-1' }, { order_id: 'o-2' }] })
  const warnRes = await ensureEvacuationPlanForAlert(warnMock.client, {
    id: 'w-1',
    school_id: 'school-A',
    tier: 'warning',
  })
  assert.deepEqual(warnRes, {
    eligible: true,
    triggered: true,
    already_active: false,
    order_count: 2,
    error: null,
  })
  assert.equal(warnMock.getRpcCalls(), 1)
  assert.deepEqual(warnMock.getLastRpcArgs(), {
    name: 'generate_evacuation_plan',
    args: { p_school_id: 'school-A' },
  })

  // Auto-escalated danger or duplicate callback skips RPC when active orders exist
  const dupMock = makeMockSupabase({ activeCount: 5 })
  const dupRes = await ensureEvacuationPlanForAlert(dupMock.client, {
    id: 'd-1',
    school_id: 'school-A',
    tier: 'danger',
  })
  assert.deepEqual(dupRes, {
    eligible: true,
    triggered: false,
    already_active: true,
    order_count: 5,
    error: null,
  })
  assert.equal(dupMock.getRpcCalls(), 0)

  // RPC failure returns graceful error without throwing
  const errMock = makeMockSupabase({ activeCount: 0, rpcError: { message: 'rpc failed' } })
  const errRes = await ensureEvacuationPlanForAlert(errMock.client, {
    id: 'd-2',
    school_id: 'school-A',
    tier: 'danger',
  })
  assert.equal(errRes.eligible, true)
  assert.equal(errRes.triggered, false)
  assert.equal(errRes.error, 'rpc failed')
})

test('ensureEvacuationPlanForAlert handles count errors, access denied, thrown RPCs, non-array RPC data, and blank tiers', async () => {
  // Invalid / blank tiers are ineligible
  for (const tier of ['', null, undefined]) {
    let called = false
    const res = await ensureEvacuationPlanForAlert(
      {
        from: () => {
          called = true
          return {}
        },
        rpc: async () => {
          called = true
          return {}
        },
      },
      { id: 'x-1', school_id: 'school-A', tier: tier as any }
    )
    assert.deepEqual(res, {
      eligible: false,
      triggered: false,
      already_active: false,
      order_count: 0,
      error: null,
    })
    assert.equal(called, false)
  }

  // Active-count query error short-circuits before RPC
  let rpcCalledOnCountErr = false
  const countErrRes = await ensureEvacuationPlanForAlert(
    {
      from: () => ({
        select: () => ({
          eq: () => ({
            in: async () => ({ count: null, error: { message: 'count query failed' } }),
          }),
        }),
      }),
      rpc: async () => {
        rpcCalledOnCountErr = true
        return { data: [], error: null }
      },
    },
    { id: 'w-err', school_id: 'school-A', tier: 'warning' }
  )
  assert.equal(rpcCalledOnCountErr, false)
  assert.deepEqual(countErrRes, {
    eligible: true,
    triggered: false,
    already_active: false,
    order_count: 0,
    error: 'count query failed',
  })

  // Exact service_role Access Denied RPC error returns gracefully without throwing
  const accessDeniedMsg =
    'Access Denied: Only a Headmaster, Superadmin, or Asset Teacher can trigger the evacuation plan for this school.'
  const deniedRes = await ensureEvacuationPlanForAlert(
    {
      from: () => ({
        select: () => ({
          eq: () => ({
            in: async () => ({ count: 0, error: null }),
          }),
        }),
      }),
      rpc: async () => ({ data: null, error: { message: accessDeniedMsg } }),
    },
    { id: 'd-denied', school_id: 'school-A', tier: 'danger' }
  )
  assert.deepEqual(deniedRes, {
    eligible: true,
    triggered: false,
    already_active: false,
    order_count: 0,
    error: accessDeniedMsg,
  })

  // Thrown runtime exception inside RPC is caught and surfaced in error
  const thrownRes = await ensureEvacuationPlanForAlert(
    {
      from: () => ({
        select: () => ({
          eq: () => ({
            in: async () => ({ count: 0, error: null }),
          }),
        }),
      }),
      rpc: async () => {
        throw new Error('network timeout')
      },
    },
    { id: 'd-throw', school_id: 'school-A', tier: 'danger' }
  )
  assert.equal(thrownRes.eligible, true)
  assert.equal(thrownRes.triggered, false)
  assert.equal(thrownRes.error, 'network timeout')

  // Non-array RPC response triggers follow-up count query for order_count
  let countCalls = 0
  const nullDataRes = await ensureEvacuationPlanForAlert(
    {
      from: () => ({
        select: () => ({
          eq: () => ({
            in: async () => {
              countCalls += 1
              return { count: countCalls === 1 ? 0 : 7, error: null }
            },
          }),
        }),
      }),
      rpc: async () => ({ data: null, error: null }),
    },
    { id: 'w-null', school_id: 'school-A', tier: 'warning' }
  )
  assert.equal(countCalls, 2)
  assert.deepEqual(nullDataRes, {
    eligible: true,
    triggered: true,
    already_active: false,
    order_count: 7,
    error: null,
  })
})

test('executeFloodAlertAction handles dismiss, missing botToken, duplicate claim races, and broadcast retries', async () => {
  const alert = {
    id: SAMPLE_UUID,
    school_id: 'school-A',
    status: 'pending_verification',
    tier: 'warning',
    station_id: 'ST-1',
    station_name: 'Batu Kawa Bridge',
    water_level_m: 4.2,
    threshold_m: 4.0,
    message: 'Rising water.',
    created_at: '2026-12-30T10:00:00.000Z',
  }
  const caller = { id: 'hm-1', role: 'headmaster', school_id: 'school-A', full_name: 'Headmaster' }

  const originalFetch = globalThis.fetch
  try {
    // 1. Dismiss happy path (0 Telegram calls, 0 RPC calls, calls onClaimed)
    let fetchCalls = 0
    let rpcCalls = 0
    let claimedCalled = false
    globalThis.fetch = (async () => {
      fetchCalls += 1
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch

    const dismissOk = await executeFloodAlertAction({
      supabaseAdmin: {
        from: () => ({
          update: () => ({
            eq: () => ({
              eq: () => ({
                select: async () => ({ data: [{ id: alert.id }], error: null }),
              }),
            }),
          }),
        }),
        rpc: async () => {
          rpcCalls += 1
          return { data: [], error: null }
        },
      },
      botToken: 'bot-token',
      alert,
      caller,
      action: 'dismiss',
      onClaimed: () => {
        claimedCalled = true
      },
    })
    assert.deepEqual(dismissOk, { ok: true, status: 'dismissed' })
    assert.equal(claimedCalled, true)
    assert.equal(fetchCalls, 0)
    assert.equal(rpcCalls, 0)

    // 2. Duplicate callback race on dismiss returns 409 alreadyHandled without calling onClaimed
    claimedCalled = false
    const dismissRace = await executeFloodAlertAction({
      supabaseAdmin: {
        from: () => ({
          update: () => ({
            eq: () => ({
              eq: () => ({
                select: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        }),
      },
      botToken: 'bot-token',
      alert,
      caller,
      action: 'dismiss',
      onClaimed: () => {
        claimedCalled = true
      },
    })
    assert.equal(dismissRace.ok, false)
    assert.equal(!dismissRace.ok && dismissRace.status, 409)
    assert.equal(!dismissRace.ok && dismissRace.alreadyHandled, true)
    assert.equal(claimedCalled, false)

    // 3. Broadcast with missing botToken fails before claiming
    let updateCalled = false
    const noTokenRes = await executeFloodAlertAction({
      supabaseAdmin: {
        from: () => ({
          update: () => {
            updateCalled = true
            return {}
          },
        }),
      },
      botToken: '',
      alert,
      caller,
      action: 'broadcast',
    })
    assert.equal(noTokenRes.ok, false)
    assert.equal(!noTokenRes.ok && noTokenRes.status, 500)
    assert.equal(updateCalled, false)

    // 4. Duplicate callback race on broadcast returns 409 alreadyHandled with 0 Telegram/RPC calls
    fetchCalls = 0
    rpcCalls = 0
    claimedCalled = false
    const broadcastRace = await executeFloodAlertAction({
      supabaseAdmin: {
        from: () => ({
          update: () => ({
            eq: () => ({
              eq: () => ({
                select: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        }),
        rpc: async () => {
          rpcCalls += 1
          return { data: [], error: null }
        },
      },
      botToken: 'bot-token',
      alert,
      caller,
      action: 'broadcast',
      onClaimed: () => {
        claimedCalled = true
      },
    })
    assert.equal(broadcastRace.ok, false)
    assert.equal(!broadcastRace.ok && broadcastRace.status, 409)
    assert.equal(!broadcastRace.ok && broadcastRace.alreadyHandled, true)
    assert.equal(claimedCalled, false)
    assert.equal(fetchCalls, 0)
    assert.equal(rpcCalls, 0)

    // 5. Full broadcast: onClaimed runs BEFORE fetch, omits reply_markup, handles partial failure + PGRST204 retry
    const events: string[] = []
    const sentPayloads: any[] = []
    const deliveryInserts: any[] = []
    let attemptCount = 0

    globalThis.fetch = (async (_url: any, init?: any) => {
      events.push('fetch')
      const body = JSON.parse(init?.body ?? '{}')
      sentPayloads.push(body)
      if (body.chat_id === '222') {
        return new Response('Forbidden: bot was blocked', { status: 403 })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch

    const schoolStaff = [
      { id: 's-1', full_name: 'Teacher 1' },
      { id: 's-2', full_name: 'Teacher 2' },
    ]
    const telegramRecipients = [
      { staff_id: 's-1', telegram_chat_id: '111' },
      { staff_id: 's-2', telegram_chat_id: '222' },
    ]
    let broadcastStaffSelect = ''
    let broadcastTgInIds: string[] = []

    const broadcastOk = await executeFloodAlertAction({
      supabaseAdmin: {
        from: (table: string) => {
          if (table === 'flood_alerts') {
            return {
              update: () => ({
                eq: () => ({
                  eq: () => ({
                    select: async () => ({ data: [{ id: alert.id }], error: null }),
                  }),
                }),
              }),
            }
          }
          if (table === 'schools') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { school_name: 'SK Rantau Panjang' },
                    error: null,
                  }),
                }),
              }),
            }
          }
          if (table === 'staff') {
            return {
              select: (cols: string) => {
                broadcastStaffSelect = cols
                return {
                  eq: async () => ({ data: schoolStaff, error: null }),
                }
              },
            }
          }
          if (table === 'staff_telegram') {
            return {
              select: () => ({
                in: (_col: string, ids: string[]) => {
                  broadcastTgInIds = ids
                  return {
                    eq: () => ({
                      not: async () => ({ data: telegramRecipients, error: null }),
                    }),
                  }
                },
              }),
            }
          }
          if (table === 'notification_template') {
            return {
              select: () => ({
                in: async () => ({ data: [], error: null }),
              }),
            }
          }
          if (table === 'alert_deliveries') {
            return {
              insert: async (row: any) => {
                attemptCount += 1
                deliveryInserts.push(row)
                // Simulate missing telegram_chat_id column on first recipient insert
                if (attemptCount === 1 && 'telegram_chat_id' in row) {
                  return { error: { code: 'PGRST204', message: 'column not found' } }
                }
                return { error: null }
              },
            }
          }
          if (table === 'evacuation_orders') {
            return {
              select: () => ({
                eq: () => ({
                  in: async () => ({ count: 0, error: null }),
                }),
              }),
            }
          }
          throw new Error(`Unexpected table: ${table}`)
        },
        rpc: async (name: string, args: any) => {
          assert.equal(name, 'generate_evacuation_plan')
          assert.deepEqual(args, { p_school_id: 'school-A' })
          return { data: [{ order_id: 'o-1' }, { order_id: 'o-2' }], error: null }
        },
      },
      botToken: 'bot-token',
      alert,
      caller,
      action: 'broadcast',
      note: 'Move laptops upstairs.',
      onClaimed: () => {
        events.push('claimed')
      },
    })

    assert.equal(broadcastStaffSelect.includes('telegram_chat_id'), false)
    assert.equal(broadcastStaffSelect.includes('alert_opt_in'), false)
    assert.deepEqual(broadcastTgInIds, ['s-1', 's-2'])
    assert.equal(events[0], 'claimed')
    assert.equal(events[1], 'fetch')
    assert.equal(sentPayloads.length, 2)
    assert.equal('reply_markup' in sentPayloads[0], false)
    assert.equal('reply_markup' in sentPayloads[1], false)
    assert.match(sentPayloads[0].text, /Move laptops upstairs\./)

    // First recipient retried without telegram_chat_id; second logged as failed
    assert.equal(deliveryInserts.length, 3)
    assert.equal('telegram_chat_id' in deliveryInserts[1], false)
    assert.equal(deliveryInserts[1].status, 'sent')
    assert.equal(deliveryInserts[2].status, 'failed')
    assert.match(deliveryInserts[2].error_message, /blocked/)

    assert.deepEqual(broadcastOk, {
      ok: true,
      status: 'broadcast',
      sent_count: 1,
      failed_count: 1,
      evacuation_plan: {
        eligible: true,
        triggered: true,
        already_active: false,
        order_count: 2,
        error: null,
      },
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('notifyHeadmastersForPendingAlert attaches inline buttons and skips alert_deliveries', async () => {
  const originalFetch = globalThis.fetch
  const sentPayloads: any[] = []
  let deliveryInserts = 0
  let hmStaffSelect = ''
  let hmTgInIds: string[] = []
  let emptySchoolTgQueried = false

  try {
    globalThis.fetch = (async (_url: any, init?: any) => {
      const body = JSON.parse(init?.body ?? '{}')
      sentPayloads.push(body)
      if (body.chat_id === 'hm-fail') {
        return new Response('Bad Request', { status: 400 })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch

    const counts = await notifyHeadmastersForPendingAlert(
      {
        from: (table: string) => {
          if (table === 'schools') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { school_name: 'SK Rantau Panjang' },
                    error: null,
                  }),
                }),
              }),
            }
          }
          if (table === 'staff') {
            return {
              select: (cols: string) => {
                hmStaffSelect = cols
                return {
                  eq: () => ({
                    in: async () => ({
                      data: [
                        { id: 'h-1', full_name: 'HM 1' },
                        { id: 'h-2', full_name: 'HM 2' },
                      ],
                      error: null,
                    }),
                  }),
                }
              },
            }
          }
          if (table === 'staff_telegram') {
            return {
              select: () => ({
                in: (_col: string, ids: string[]) => {
                  hmTgInIds = ids
                  return {
                    not: async () => ({
                      data: [
                        { staff_id: 'h-1', telegram_chat_id: 'hm-ok' },
                        { staff_id: 'h-2', telegram_chat_id: 'hm-fail' },
                      ],
                      error: null,
                    }),
                  }
                },
              }),
            }
          }
          if (table === 'notification_template') {
            return {
              select: () => ({
                in: async () => ({ data: [], error: null }),
              }),
            }
          }
          if (table === 'alert_deliveries') {
            deliveryInserts += 1
          }
          throw new Error(`Unexpected table: ${table}`)
        },
      },
      'bot-token',
      {
        id: SAMPLE_UUID,
        school_id: 'school-A',
        status: 'pending_verification',
        tier: 'warning',
        station_name: 'Batu Kawa Bridge',
        water_level_m: 4.15,
        threshold_m: 4.0,
        message: 'Warning level reached.',
        created_at: '2026-12-30T10:00:00.000Z',
      }
    )

    assert.equal(hmStaffSelect.includes('telegram_chat_id'), false)
    assert.deepEqual(hmTgInIds, ['h-1', 'h-2'])
    assert.deepEqual(counts, { notifiedCount: 1, failedCount: 1 })
    assert.equal(deliveryInserts, 0)
    assert.equal(sentPayloads.length, 2)
    assert.equal(sentPayloads[0].reply_markup.inline_keyboard[0][0].callback_data, `fa:b:${SAMPLE_UUID}`)
    assert.equal(sentPayloads[0].reply_markup.inline_keyboard[0][1].callback_data, `fa:d:${SAMPLE_UUID}`)

    // Empty headmaster list short-circuits without querying staff_telegram
    const emptyCounts = await notifyHeadmastersForPendingAlert(
      {
        from: (table: string) => {
          if (table === 'schools') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { school_name: 'SK Empty' }, error: null }),
                }),
              }),
            }
          }
          if (table === 'staff') {
            return {
              select: () => ({
                eq: () => ({
                  in: async () => ({ data: [], error: null }),
                }),
              }),
            }
          }
          if (table === 'staff_telegram') {
            emptySchoolTgQueried = true
          }
          if (table === 'notification_template') {
            return {
              select: () => ({
                in: async () => ({ data: [], error: null }),
              }),
            }
          }
          throw new Error(`Unexpected table: ${table}`)
        },
      },
      'bot-token',
      {
        id: SAMPLE_UUID,
        school_id: 'school-empty',
        status: 'pending_verification',
        tier: 'warning',
        station_name: 'Batu Kawa Bridge',
        water_level_m: 4.15,
        threshold_m: 4.0,
        message: 'Warning level reached.',
        created_at: '2026-12-30T10:00:00.000Z',
      }
    )
    assert.equal(emptySchoolTgQueried, false)
    assert.deepEqual(emptyCounts, { notifiedCount: 0, failedCount: 0 })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('keyboard byte-limit, escalation reset, and resolveAlertEscalation edge cases', async () => {
  // Oversized alertId throws
  assert.throws(
    () => buildHeadmasterVerificationKeyboard('x'.repeat(70)),
    /exceeds 64 bytes/
  )

  const nowMs = Date.parse('2026-12-30T10:00:00.000Z')
  const minsAgo = (m: number) => new Date(nowMs - m * 60_000).toISOString()

  // currentAlertId is excluded from carry-forward check
  assert.deepEqual(
    evaluateEscalationPolicy(
      'danger',
      [
        { id: 'curr', tier: 'warning', status: 'broadcast', verified_by: 'hm-1', created_at: minsAgo(1) },
      ],
      { nowMs, currentAlertId: 'curr' }
    ),
    { requiresVerification: true, reason: 'danger_requires_verification' }
  )

  // cleared / resolved / normal rows reset carry-forward
  for (const resetRow of [
    { id: 'r-1', tier: 'warning', status: 'cleared', created_at: minsAgo(5) },
    { id: 'r-2', tier: 'danger', status: 'resolved', created_at: minsAgo(5) },
    { id: 'r-3', tier: 'normal', status: 'broadcast', created_at: minsAgo(5) },
  ]) {
    assert.deepEqual(
      evaluateEscalationPolicy(
        'danger',
        [
          { id: 'w-ok', tier: 'warning', status: 'broadcast', verified_by: 'hm-1', created_at: minsAgo(60) },
          resetRow,
        ],
        { nowMs }
      ),
      { requiresVerification: true, reason: 'danger_requires_verification' }
    )
  }

  // Missing stationId fails safe without querying DB
  let queried = false
  const noStation = await resolveAlertEscalation(
    {
      from: () => {
        queried = true
        return {}
      },
    },
    { schoolId: 'school-A', stationId: null, tier: 'danger' }
  )
  assert.equal(queried, false)
  assert.equal(noStation.requiresVerification, true)

  // Thrown DB exception fails safe to requiring verification
  const throwRes = await resolveAlertEscalation(
    {
      from: () => {
        throw new Error('connection reset')
      },
    },
    { schoolId: 'school-A', stationId: 'ST-1', tier: 'danger' }
  )
  assert.equal(throwRes.requiresVerification, true)
})

test('executeFloodAlertAction records verified_by_role and falls back on missing column (42703)', async () => {
  const alert = {
    id: SAMPLE_UUID,
    school_id: 'school-A',
    status: 'pending_verification',
    tier: 'warning',
    station_id: 'ST-1',
    station_name: 'Batu Kawa Bridge',
    water_level_m: 4.2,
    threshold_m: 4.0,
    message: 'Rising water.',
    created_at: '2026-12-30T10:00:00.000Z',
  }
  const assetCaller = {
    id: 'asset-1',
    role: 'asset_teacher',
    school_id: 'school-A',
    full_name: 'Asset Teacher',
  }

  const capturedPayloads: Array<Record<string, unknown>> = []
  const okRes = await executeFloodAlertAction({
    supabaseAdmin: {
      from: () => ({
        update: (payload: Record<string, unknown>) => {
          capturedPayloads.push(payload)
          return {
            eq: () => ({
              eq: () => ({
                select: async () => ({ data: [{ id: alert.id }], error: null }),
              }),
            }),
          }
        },
      }),
    },
    botToken: 'bot-token',
    alert,
    caller: assetCaller,
    action: 'dismiss',
  })

  assert.deepEqual(okRes, { ok: true, status: 'dismissed' })
  assert.equal(capturedPayloads.length, 1)
  assert.equal(capturedPayloads[0].verified_by, 'asset-1')
  assert.equal(capturedPayloads[0].verified_by_role, 'asset_teacher')

  const fallbackPayloads: Array<Record<string, unknown>> = []
  const fallbackRes = await executeFloodAlertAction({
    supabaseAdmin: {
      from: () => ({
        update: (payload: Record<string, unknown>) => {
          fallbackPayloads.push(payload)
          return {
            eq: () => ({
              eq: () => ({
                select: async () =>
                  fallbackPayloads.length === 1
                    ? { data: null, error: { code: '42703', message: 'column "verified_by_role" does not exist' } }
                    : { data: [{ id: alert.id }], error: null },
              }),
            }),
          }
        },
      }),
    },
    botToken: 'bot-token',
    alert,
    caller: assetCaller,
    action: 'dismiss',
  })

  assert.deepEqual(fallbackRes, { ok: true, status: 'dismissed' })
  assert.equal(fallbackPayloads.length, 2)
  assert.equal('verified_by_role' in fallbackPayloads[0], true)
  assert.equal('verified_by_role' in fallbackPayloads[1], false)
  assert.equal(fallbackPayloads[1].verified_by, 'asset-1')
})

test('resolveSimulatedAlertPolicy always requires verification without auto-broadcast', () => {
  const policy = resolveSimulatedAlertPolicy()
  assert.deepEqual(policy, {
    status: 'pending_verification',
    requiresVerification: true,
    autoBroadcast: false,
    reason: 'simulation_requires_verification',
  })
})

test('constantTimeEqual and boundary checks across exported pure helpers', () => {
  // constantTimeEqual
  assert.equal(constantTimeEqual('abc', 'abc'), true)
  assert.equal(constantTimeEqual('', ''), true)
  assert.equal(constantTimeEqual('abc', 'abd'), false)
  assert.equal(constantTimeEqual('abc', 'abcd'), false)
  assert.equal(constantTimeEqual('é', 'e'), false)

  // parseFloodAlertCallbackData: uppercase UUID accepted, trailing space rejected
  const upperUuid = SAMPLE_UUID.toUpperCase()
  assert.deepEqual(parseFloodAlertCallbackData(`fa:b:${upperUuid}`), {
    action: 'broadcast',
    alertId: upperUuid,
  })
  assert.equal(parseFloodAlertCallbackData(`fa:b:${SAMPLE_UUID} `), null)

  // evaluateCallbackGuard: headmaster without school_id is rejected
  const headNullSchool = { id: 'hm-null', role: 'headmaster', school_id: null }
  const guardRes = evaluateCallbackGuard(headNullSchool, {
    school_id: 'school-A',
    status: 'pending_verification',
  })
  assert.equal(guardRes.ok, false)
  assert.equal(!guardRes.ok && guardRes.reason, 'unauthorized')

  // evaluateEscalationPolicy: unconfirmed pending_verification warning + unsorted history
  const nowMs = Date.parse('2026-12-30T10:00:00.000Z')
  const minsAgo = (m: number) => new Date(nowMs - m * 60_000).toISOString()

  assert.deepEqual(
    evaluateEscalationPolicy(
      'danger',
      [{ id: 'w-pending', tier: 'warning', status: 'pending_verification', created_at: minsAgo(10) }],
      { nowMs }
    ),
    { requiresVerification: true, reason: 'danger_requires_verification' }
  )

  assert.deepEqual(
    evaluateEscalationPolicy(
      'danger',
      [
        { id: 'w-old-dismissed', tier: 'warning', status: 'dismissed', created_at: minsAgo(120) },
        { id: 'w-new-confirmed', tier: 'warning', status: 'broadcast', verified_by: 'hm-2', created_at: minsAgo(15) },
      ],
      { nowMs }
    ),
    {
      requiresVerification: false,
      reason: 'danger_carried_from_confirmed_warning',
      carriedVerifiedBy: 'hm-2',
    }
  )

  // shouldTriggerEvacuationPlan normalizes case and surrounding whitespace
  assert.equal(shouldTriggerEvacuationPlan(' WARNING '), true)
  assert.equal(shouldTriggerEvacuationPlan(' Danger\t'), true)
  assert.equal(shouldTriggerEvacuationPlan(' ALERT '), false)
  assert.equal(shouldTriggerEvacuationPlan('normal'), false)
})
