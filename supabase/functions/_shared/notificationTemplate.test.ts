import test from 'node:test'
import assert from 'node:assert/strict'
import {
  escapeTelegramMarkdown,
  getDefaultTemplate,
  loadNotificationTemplate,
  renderNotificationTemplate,
  renderWorkflowTemplate,
} from './notificationTemplate.ts'

test('renderNotificationTemplate replaces all 8 tokens and includes NOTE_BLOCK only when note is set', () => {
  const body = [
    '[{{TIER}}] {{SCHOOL_NAME}} | {{STATION_NAME}}',
    'Level {{WATER_LEVEL}} / {{THRESHOLD}} at {{CREATED_AT}}',
    '{{MESSAGE}}',
    '{{NOTE_BLOCK}}',
  ].join('\n')

  const withNote = renderNotificationTemplate(body, {
    tier: 'danger',
    schoolName: 'SK Rantau Panjang',
    stationName: 'Batu Kawa Bridge',
    waterLevel: 4.5,
    threshold: 4,
    message: 'Water rising rapidly.',
    note: 'Move ICT equipment upstairs.',
    createdAt: '30 Dec 2026, 05:00 PM MYT',
  })

  assert.match(withNote, /\[DANGER\] SK Rantau Panjang \| Batu Kawa Bridge/)
  assert.match(withNote, /Level 4\.50 \/ 4\.00 at 30 Dec 2026, 05:00 PM MYT/)
  assert.match(withNote, /Water rising rapidly\./)
  assert.match(withNote, /\*Headmaster Note:\* Move ICT equipment upstairs\./)

  const withoutNote = renderNotificationTemplate(body, {
    tier: 'alert',
    schoolName: 'SK Rantau Panjang',
    stationName: 'Batu Kawa Bridge',
    waterLevel: 2.1,
    threshold: 2,
    message: 'Monitor closely.',
    note: '   ',
    createdAt: '30 Dec 2026, 05:00 PM MYT',
  })

  assert.doesNotMatch(withoutNote, /Headmaster Note/)
  assert.equal(withoutNote.endsWith('Monitor closely.'), true)
})

test('escapeTelegramMarkdown escapes special chars and avoids double interpolation', () => {
  assert.equal(escapeTelegramMarkdown('a*b_c`d[e'), 'a\\*b\\_c\\`d\\[e')

  const rendered = renderNotificationTemplate('*Station:* {{STATION_NAME}}\n{{MESSAGE}}{{NOTE_BLOCK}}', {
    stationName: 'Sungai_Sarawak *West* [1]',
    message: 'Check `sensor_01` and {{NOTE_BLOCK}}',
    note: 'Verify *now*_[ok]',
  })

  assert.match(rendered, /\*Station:\* Sungai\\_Sarawak \\\*West\\\* \\\[1\]/)
  assert.match(rendered, /Check \\`sensor\\_01\\` and \{\{NOTE\\_BLOCK\}\}/)
  assert.match(rendered, /\*Headmaster Note:\* Verify \\\*now\\\*\\_\\\[ok\]/)
})

test('loadNotificationTemplate prefers primary type over legacy fallback', async () => {
  const rows = [
    { template_id: 't-legacy', type: 'danger', message_body: 'LEGACY {{TIER}}' },
    { template_id: 't-primary', type: 'flood_danger', message_body: 'PRIMARY {{TIER}}' },
  ]
  const client = {
    from: () => ({
      select: () => ({
        in: async () => ({ data: rows, error: null }),
      }),
    }),
  }

  const chosen = await loadNotificationTemplate(client, ['flood_danger', 'danger'])
  assert.equal(chosen.template_id, 't-primary')
  assert.equal(chosen.type, 'flood_danger')
  assert.equal(chosen.from_fallback, false)

  const legacyOnly = {
    from: () => ({
      select: () => ({
        in: async () => ({ data: [rows[0]], error: null }),
      }),
    }),
  }
  const chosenLegacy = await loadNotificationTemplate(legacyOnly, ['flood_danger', 'danger'])
  assert.equal(chosenLegacy.template_id, 't-legacy')
  assert.equal(chosenLegacy.type, 'danger')
  assert.equal(chosenLegacy.from_fallback, false)

  const pendingClient = {
    from: () => ({
      select: () => ({
        in: async () => ({
          data: [{ template_id: 't-hm', type: 'flood_pending_headmaster', message_body: 'HM {{STATION_NAME}}' }],
          error: null,
        }),
      }),
    }),
  }
  const pending = await loadNotificationTemplate(pendingClient, ['flood_pending_headmaster'])
  assert.equal(pending.template_id, 't-hm')
  assert.equal(pending.from_fallback, false)
})

test('loadNotificationTemplate falls back safely on empty rows, blank body, query error, or throw', async () => {
  const cases = [
    { from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }) },
    {
      from: () => ({
        select: () => ({
          in: async () => ({
            data: [{ template_id: 'blank', type: 'flood_warning', message_body: '   ' }],
            error: null,
          }),
        }),
      }),
    },
    { from: () => ({ select: () => ({ in: async () => ({ data: null, error: { message: 'db down' } }) }) }) },
    {
      from: () => ({
        select: () => ({
          in: async () => {
            throw new Error('network error')
          },
        }),
      }),
    },
  ]

  for (const client of cases) {
    const result = await loadNotificationTemplate(client, ['flood_warning', 'warning'])
    assert.equal(result.template_id, null)
    assert.equal(result.type, 'flood_warning')
    assert.equal(result.from_fallback, true)
    assert.equal(result.message_body, getDefaultTemplate('flood_warning'))
  }
})

test('renderWorkflowTemplate replaces all 8 tokens, escapes Markdown, and avoids double interpolation', () => {
  const body = [
    '[{{DECISION}}] {{SCHOOL_NAME}}',
    '{{ASSET_NAME}} ({{ASSET_TAG}}) @ {{LOCATION}}',
    'By {{ACTOR_NAME}} at {{CREATED_AT}}',
    '{{NOTE_BLOCK}}',
  ].join('\n')

  const rendered = renderWorkflowTemplate(body, {
    schoolName: 'SK_Rantau *Panjang*',
    assetName: 'Laptop [Lab_1]',
    assetTag: 'YBA1346-00012',
    location: 'Block A > Room_2',
    actorName: 'Ali `Admin`',
    decision: 'approved',
    note: 'Check {{ASSET_NAME}} *now*',
    createdAt: '02 Jan 2027, 09:30 PM MYT',
  })

  assert.match(rendered, /\[APPROVED\] SK\\_Rantau \\\*Panjang\\\*/)
  assert.match(rendered, /Laptop \\\[Lab\\_1\] \(YBA1346-00012\) @ Block A > Room\\_2/)
  assert.match(rendered, /By Ali \\`Admin\\` at 02 Jan 2027, 09:30 PM MYT/)
  assert.match(rendered, /\*Note:\* Check \{\{ASSET\\_NAME\}\} \\\*now\\\*/)

  const withoutNote = renderWorkflowTemplate(body, {
    schoolName: 'SK Rantau Panjang',
    assetName: 'Chair',
    assetTag: 'YBA1346-00001',
    location: 'Room 1',
    actorName: 'Siti',
    decision: 'dismissed',
    note: '   ',
    createdAt: '02 Jan 2027, 09:30 PM MYT',
  })

  assert.doesNotMatch(withoutNote, /\*Note:\*/)
})

test('getDefaultTemplate and loadNotificationTemplate provide fallbacks for all 5 workflow keys', async () => {
  const keys = [
    'disposal_suggestion_received',
    'disposal_suggestion_decided',
    'disposal_request_decided',
    'asset_audit_requested',
    'asset_move_decided',
  ]

  const emptyClient = {
    from: () => ({
      select: () => ({
        in: async () => ({ data: [], error: null }),
      }),
    }),
  }

  for (const key of keys) {
    const loaded = await loadNotificationTemplate(emptyClient, [key])
    assert.equal(loaded.from_fallback, true)
    assert.equal(loaded.type, key)
    assert.equal(loaded.message_body, getDefaultTemplate(key))
    assert.match(loaded.message_body, /\{\{ASSET_NAME\}\}/)
  }
})
