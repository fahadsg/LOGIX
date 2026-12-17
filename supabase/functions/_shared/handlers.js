// Request handlers of the WhatsApp Edge Functions. Standard Request/Response only, so they run in Deno
// (Supabase) and in the Node unit tests. deps: { env, db, send, now }; db is supabase/functions/_shared/db.ts
// (or a fake in tests).
import { dueForConfirm, autoPlan, sendBatch, verifySignature, applyWebhook } from './whatsapp.js'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const same = (a, b) => {
  if (!a || !b || a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
const originOf = (env, req) => {
  const raw = env.APP_URL || req.headers.get('origin') || ''
  try {
    const u = new URL(raw)
    if (u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1') return u.origin
  } catch { /* not a URL */ }
  return null
}

// POST { action: 'status' } → { configured }; POST { action: 'send', city, day } → sends that day's messages
// (dispatchers and admins, signed in). With the x-cron-secret header: the automatic run for every company
// that turned it on (evening batch for tomorrow and reminders).
export async function handleSend(req, { env, db, send, now = new Date() }) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const cron = same(req.headers.get('x-cron-secret') || '', env.CRON_SECRET || '')
  let user = null
  if (!cron) {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    user = jwt ? await db.userFromJwt(jwt) : null
    if (!user) return json({ error: 'Sign in first' }, 401)
    if (!['admin', 'dispatcher'].includes(user.role)) return json({ error: 'Only dispatchers and admins can send messages' }, 403)
  }
  const body = await req.json().catch(() => ({}))
  const configured = Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID)
  if (!cron && body.action === 'status') return json({ configured, appUrl: Boolean(env.APP_URL), cron: Boolean(env.CRON_SECRET) })
  if (!configured) return json({ error: 'WhatsApp is not set up' }, 400)
  const origin = cron ? originOf({ APP_URL: env.APP_URL }, req) : originOf(env, req)
  if (!origin) return json({ error: 'Set APP_URL (the address of the portal) in the Edge Function secrets' }, 400)

  const total = { sent: 0, reminders: 0, failed: 0, errors: [] }
  const add = (r) => { total.sent += r.sent; total.reminders += r.reminders; total.failed += r.failed; total.errors.push(...r.errors) }
  const run = async (org, confirm, remind) => {
    if (!confirm.length && !remind.length) return
    const customers = await db.customerNames(org.id)
    add(await sendBatch({ org, confirm, remind, repo: db.repo(org.id), send, origin, now, customers }))
  }
  if (cron) {
    for (const org of await db.autoOrgs()) {
      const deliveries = await db.openDeliveries(org.id)
      const plan = autoPlan(org, deliveries, await db.reminders(org.id), now)
      await run(org, plan.confirm, plan.remind)
    }
  } else {
    if (body.action !== 'send' || !/^\d{4}-\d{2}-\d{2}$/.test(body.day || '')) return json({ error: 'Choose a day' }, 400)
    const org = await db.org(user.orgId)
    const confirm = dueForConfirm(await db.openDeliveries(user.orgId), { day: body.day, city: body.city || null })
    await run(org, confirm, [])
  }
  total.errors = [...new Set(total.errors)].slice(0, 5)
  return json(total)
}

// Meta's webhook: GET verifies the subscription, POST brings delivery receipts and customers' replies.
export async function handleWebhook(req, { env, db, now = new Date() }) {
  const url = new URL(req.url)
  if (req.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && env.WHATSAPP_VERIFY_TOKEN
      && same(url.searchParams.get('hub.verify_token') || '', env.WHATSAPP_VERIFY_TOKEN)
    return ok ? new Response(url.searchParams.get('hub.challenge') || '', { status: 200 }) : new Response('Forbidden', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const raw = await req.text()
  if (!(await verifySignature(raw, req.headers.get('x-hub-signature-256'), env.WHATSAPP_APP_SECRET))) return new Response('Bad signature', { status: 401 })
  let body
  try { body = JSON.parse(raw) } catch { return new Response('Bad request', { status: 400 }) }
  await applyWebhook(body, db.webhook(), now)
  return new Response('ok', { status: 200 })
}
