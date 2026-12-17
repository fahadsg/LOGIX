import { describe, it, expect } from 'vitest'
import { createHmac } from 'node:crypto'
import {
  riyadhNow, addDays, dayText, templatePayload, templateParams, dueForConfirm, dueForReminder, autoPlan, sendBatch,
  parseWebhook, nextStatus, applyWebhook, verifySignature, cloudSend,
} from '../supabase/functions/_shared/whatsapp.js'
import { handleSend, handleWebhook } from '../supabase/functions/_shared/handlers.js'

const at = (iso) => new Date(iso) // UTC
const stop = (id, extra = {}) => ({ id, city: 'Riyadh', status: 'Assigned', day: '2026-12-16', phone: '0551234567', recipient: 'Sara', customerId: 'CUS-1', confirmStatus: null, ...extra })
const org = { id: 'org1', name: 'LOGIX', whatsappAuto: true, whatsappSendTime: '18:00', whatsappReminderHours: 3, whatsappTemplate: 'delivery_confirm', whatsappLanguage: 'ar' }

function fakeRepo() {
  const marked = []
  const rows = []
  return { marked, rows, markSent: async (id, token, when) => { marked.push({ id, token, when }) }, log: async (r) => { rows.push(...r) } }
}

describe('WhatsApp automatic confirmations', () => {
  it('works in Riyadh time', () => {
    expect(riyadhNow(at('2026-12-15T15:30:00Z'))).toEqual({ day: '2026-12-15', minutes: 18 * 60 + 30 })
    expect(riyadhNow(at('2026-12-15T22:00:00Z')).day).toBe('2026-12-16')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(dayText('2026-12-16', '2026-12-15')).toMatch(/^غداً .*16/)
    expect(dayText('2026-12-15', '2026-12-15')).toMatch(/^اليوم/)
    expect(dayText(null)).toBe('قريباً')
  })

  it('builds the template message', () => {
    const p = templatePayload({ to: '966551234567', template: 'delivery_confirm', language: 'ar', params: templateParams({ recipient: '', company: 'X', reference: 'SHP-1', day: 'غداً', link: 'https://a/c/t' }) })
    expect(p).toMatchObject({ messaging_product: 'whatsapp', to: '966551234567', type: 'template', template: { name: 'delivery_confirm', language: { code: 'ar' } } })
    expect(p.template.components[0].parameters.map((x) => x.text)).toEqual(['عميلنا', 'X', 'SHP-1', 'غداً', 'https://a/c/t'])
  })

  it('chooses who gets a message and a reminder', () => {
    const list = [stop('a'), stop('b', { confirmStatus: 'sent' }), stop('c', { phone: null }), stop('d', { day: '2026-12-17' }), stop('e', { status: 'Delivered' }),
      stop('f', { status: 'Pending', day: null }), stop('g', { city: 'Jeddah' })]
    expect(dueForConfirm(list, { day: '2026-12-16' }).map((x) => x.id)).toEqual(['a', 'f', 'g'])
    expect(dueForConfirm(list, { day: '2026-12-16', city: 'Riyadh' }).map((x) => x.id)).toEqual(['a', 'f'])
    const sent = [
      stop('r1', { confirmStatus: 'sent', confirmToken: 't'.repeat(24), confirmSentAt: '2026-12-15T15:00:00Z' }),
      stop('r2', { confirmStatus: 'sent', confirmToken: 't'.repeat(24), confirmSentAt: '2026-12-15T17:30:00Z' }),
      stop('r3', { confirmStatus: 'sent', confirmToken: 't'.repeat(24), confirmSentAt: '2026-12-15T15:00:00Z' }),
      stop('r4', { confirmStatus: 'confirmed', confirmToken: 't'.repeat(24), confirmSentAt: '2026-12-15T15:00:00Z' }),
    ]
    const r = dueForReminder(sent, [{ deliveryId: 'r3', kind: 'reminder' }], { now: at('2026-12-15T18:30:00Z'), hours: 3 })
    expect(r.map((x) => x.id)).toEqual(['r1'])
    expect(dueForReminder(sent, [], { now: at('2026-12-15T18:30:00Z'), hours: 0 })).toEqual([])
  })

  it('sends the evening batch for tomorrow, not at night or when turned off', () => {
    const list = [stop('a'), stop('b', { day: '2026-12-15' })]
    expect(autoPlan(org, list, [], at('2026-12-15T14:00:00Z')).confirm).toEqual([]) // 17:00 Riyadh
    const p = autoPlan(org, list, [], at('2026-12-15T15:10:00Z')) // 18:10
    expect(p.day).toBe('2026-12-16')
    expect(p.confirm.map((x) => x.id)).toEqual(['a'])
    expect(autoPlan(org, list, [], at('2026-12-15T18:30:00Z')).confirm).toEqual([]) // 21:30: quiet
    expect(autoPlan({ ...org, whatsappAuto: false }, list, [], at('2026-12-15T15:10:00Z')).confirm).toEqual([])
  })

  it('sends, records and gives each stop a link', async () => {
    const repo = fakeRepo()
    const payloads = []
    const send = async (p) => { payloads.push(p); return p.to === '966559999999' ? { ok: false, error: 'Recipient not on WhatsApp' } : { ok: true, id: `wamid.${payloads.length}` } }
    const r = await sendBatch({
      org, repo, send, origin: 'https://portal.test', now: at('2026-12-15T15:10:00Z'),
      confirm: [stop('a'), stop('b', { phone: '12' }), stop('c', { phone: '0559999999' })],
      remind: [stop('d', { confirmStatus: 'sent', confirmToken: 'x'.repeat(24) })],
    })
    expect(r).toMatchObject({ sent: 1, reminders: 1, failed: 2 })
    expect(repo.marked.map((m) => m.id)).toEqual(['a'])
    expect(repo.marked[0].token).toMatch(/^[\w-]{24}$/)
    expect(payloads[0].template.components[0].parameters[4].text).toBe(`https://portal.test/c/${repo.marked[0].token}`)
    expect(payloads.find((p) => p.template.components[0].parameters[4].text.endsWith('x'.repeat(24)))).toBeTruthy()
    expect(repo.rows.map((x) => [x.deliveryId, x.kind, x.status])).toEqual(expect.arrayContaining([
      ['a', 'confirm', 'sent'], ['b', 'confirm', 'failed'], ['c', 'confirm', 'failed'], ['d', 'reminder', 'sent']]))
    expect(repo.rows.find((x) => x.deliveryId === 'c').error).toBe('Recipient not on WhatsApp')
  })

  it('calls the Cloud API', async () => {
    let req
    const f = async (url, init) => { req = { url, init }; return new Response(JSON.stringify({ messages: [{ id: 'wamid.X' }] }), { status: 200 }) }
    expect(await cloudSend({ a: 1 }, { token: 'TKN', phoneNumberId: '123', fetch: f })).toEqual({ ok: true, id: 'wamid.X' })
    expect(req.url).toBe('https://graph.facebook.com/v21.0/123/messages')
    expect(req.init.headers.Authorization).toBe('Bearer TKN')
    const bad = async () => new Response(JSON.stringify({ error: { message: 'Template not found' } }), { status: 400 })
    expect(await cloudSend({}, { token: 'T', phoneNumberId: '1', fetch: bad })).toEqual({ ok: false, error: 'Template not found' })
  })

  it('reads delivery receipts and replies from the webhook', async () => {
    const body = { entry: [{ changes: [{ value: {
      statuses: [{ id: 'w1', status: 'delivered' }, { id: 'w1', status: 'sent' }, { id: 'w2', status: 'failed', errors: [{ title: 'Undeliverable' }] }, { id: 'zz', status: 'read' }],
      messages: [{ id: 'm1', from: '966551234567', timestamp: '1765800000', type: 'text', text: { body: 'تمام، بعد العصر' } }, { id: 'm2', from: '966500000000', type: 'text', text: { body: 'hi' } }],
    } }] }] }
    expect(parseWebhook(body).statuses).toHaveLength(4)
    expect(nextStatus('read', 'delivered')).toBe('read')
    expect(nextStatus('sent', 'failed')).toBe('failed')
    const st = new Map([['w1', 'sent'], ['w2', 'sent']])
    const logged = []
    const repo = {
      messagesByWaId: async (ids) => ids.filter((i) => st.has(i)).map((waId) => ({ waId, status: st.get(waId) })),
      setStatus: async (waId, status, error) => { st.set(waId, status); if (error) st.set(`${waId}:error`, error) },
      lastMessageTo: async (phone) => (phone === '966551234567' ? { orgId: 'org1', deliveryId: 'a' } : null),
      log: async (rows) => { logged.push(...rows) },
    }
    expect(await applyWebhook(body, repo)).toEqual({ statuses: 4, replies: 1 })
    expect(st.get('w1')).toBe('delivered')
    expect(st.get('w2')).toBe('failed')
    expect(st.get('w2:error')).toBe('Undeliverable')
    expect(logged[0]).toMatchObject({ orgId: 'org1', deliveryId: 'a', kind: 'reply', status: 'received', body: 'تمام، بعد العصر' })
  })

  it('checks Meta\'s signature', async () => {
    const raw = '{"a":1}'
    const sig = `sha256=${createHmac('sha256', 'app-secret').update(raw).digest('hex')}`
    expect(await verifySignature(raw, sig, 'app-secret')).toBe(true)
    expect(await verifySignature(raw, sig, 'other')).toBe(false)
    expect(await verifySignature(raw, null, 'app-secret')).toBe(false)
    expect(await verifySignature(raw, sig, '')).toBe(false)
  })
})

describe('WhatsApp Edge Functions', () => {
  const env = { WHATSAPP_TOKEN: 'T', WHATSAPP_PHONE_NUMBER_ID: '1', APP_URL: 'https://portal.test', CRON_SECRET: 'c'.repeat(32), WHATSAPP_VERIFY_TOKEN: 'verify-me', WHATSAPP_APP_SECRET: 'app-secret' }
  const makeDb = (deliveries) => {
    const repo = fakeRepo()
    return {
      userFromJwt: async (jwt) => ({ disp: { orgId: 'org1', role: 'dispatcher' }, cust: { orgId: 'org1', role: 'customer' } })[jwt] || null,
      org: async () => org, autoOrgs: async () => [org], openDeliveries: async () => deliveries, reminders: async () => [],
      customerNames: async () => new Map([['CUS-1', 'Store']]), repo: () => repo, webhook: () => ({ messagesByWaId: async () => [], setStatus: async () => {}, lastMessageTo: async () => null, log: async () => {} }),
      get marked() { return repo.marked },
    }
  }
  const post = (body, headers = {}) => new Request('https://fn.test/whatsapp-send', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  const send = async () => ({ ok: true, id: `wamid.${Math.random()}` })

  it('only lets staff send, and says whether WhatsApp is set up', async () => {
    const db = makeDb([stop('a')])
    expect((await handleSend(new Request('https://fn.test', { method: 'OPTIONS' }), { env, db, send })).status).toBe(200)
    expect((await handleSend(post({ action: 'status' }), { env, db, send })).status).toBe(401)
    expect((await handleSend(post({ action: 'status' }, { authorization: 'Bearer cust' }), { env, db, send })).status).toBe(403)
    expect((await handleSend(post({ action: 'send', day: '2026-12-16' }, { 'x-cron-secret': 'wrong' }), { env, db, send })).status).toBe(401)
    const s = await handleSend(post({ action: 'status' }, { authorization: 'Bearer disp' }), { env, db, send })
    expect(await s.json()).toEqual({ configured: true, appUrl: true, cron: true })
    const off = await handleSend(post({ action: 'send', day: '2026-12-16' }, { authorization: 'Bearer disp' }), { env: { ...env, WHATSAPP_TOKEN: '' }, db, send })
    expect(off.status).toBe(400)
  })

  it('sends a day on request and the evening batch on the cron call', async () => {
    const db = makeDb([stop('a'), stop('b', { city: 'Jeddah' })])
    const r = await handleSend(post({ action: 'send', city: 'Riyadh', day: '2026-12-16' }, { authorization: 'Bearer disp' }), { env, db, send, now: at('2026-12-15T10:00:00Z') })
    expect(await r.json()).toMatchObject({ sent: 1, failed: 0 })
    expect(db.marked.map((m) => m.id)).toEqual(['a'])
    const db2 = makeDb([stop('a'), stop('b', { city: 'Jeddah' })])
    const early = await handleSend(post({}, { 'x-cron-secret': env.CRON_SECRET }), { env, db: db2, send, now: at('2026-12-15T10:00:00Z') })
    expect(await early.json()).toMatchObject({ sent: 0 })
    const evening = await handleSend(post({}, { 'x-cron-secret': env.CRON_SECRET }), { env, db: db2, send, now: at('2026-12-15T15:05:00Z') })
    expect(await evening.json()).toMatchObject({ sent: 2 })
  })

  it('verifies the webhook subscription and signatures', async () => {
    const db = makeDb([])
    const ok = await handleWebhook(new Request('https://fn.test/w?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42'), { env, db })
    expect(ok.status).toBe(200)
    expect(await ok.text()).toBe('42')
    expect((await handleWebhook(new Request('https://fn.test/w?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42'), { env, db })).status).toBe(403)
    const raw = JSON.stringify({ entry: [] })
    expect((await handleWebhook(new Request('https://fn.test/w', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': 'sha256=00' } }), { env, db })).status).toBe(401)
    const sig = `sha256=${createHmac('sha256', 'app-secret').update(raw).digest('hex')}`
    expect((await handleWebhook(new Request('https://fn.test/w', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': sig } }), { env, db })).status).toBe(200)
  })
})
