// Automatic WhatsApp confirmations (WhatsApp Business Cloud API, Meta).
// Plain JavaScript with no imports: used by the Supabase Edge Functions (Deno), by the app in demo mode
// and by the unit tests (Node). Nothing here holds a secret; tokens come from the Edge Function's secrets.

export const GRAPH_API = 'https://graph.facebook.com/v21.0'
export const OPEN = ['Pending', 'Assigned', 'NoAnswer']
export const MESSAGE_STATUSES = ['sent', 'delivered', 'read', 'failed', 'received']
export const QUIET_FROM = 21 * 60 // no automatic messages after 21:00 …
export const QUIET_UNTIL = 9 * 60 // … or before 09:00 (Riyadh time)
const RIYADH_MIN = 180 // UTC+3, no daylight saving

export const DEFAULT_AUTO = { whatsappAuto: false, whatsappSendTime: '18:00', whatsappReminderHours: 3, whatsappTemplate: 'delivery_confirm', whatsappLanguage: 'ar' }

const clockMin = (hhmm) => { const [h, m] = String(hhmm || '00:00').split(':').map(Number); return h * 60 + (m || 0) }

// Riyadh date (YYYY-MM-DD) and minutes after midnight.
export function riyadhNow(date = new Date()) {
  const t = new Date(date.getTime() + RIYADH_MIN * 60000)
  return { day: t.toISOString().slice(0, 10), minutes: t.getUTCHours() * 60 + t.getUTCMinutes() }
}
export const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function newToken() {
  const bytes = new Uint8Array(18)
  globalThis.crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Phone number in the international form WhatsApp needs (Saudi numbers: 05x… or 5x… become 9665x…).
export function waNumber(phone) {
  let d = String(phone || '').replace(/[^\d]/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.startsWith('05') && d.length === 10) d = `966${d.slice(1)}`
  else if (d.startsWith('5') && d.length === 9) d = `966${d}`
  return d.length >= 11 ? d : null
}

// The delivery day in words, e.g. "غداً الأربعاء 16 ديسمبر".
export function dayText(day, today) {
  if (!day) return 'قريباً'
  const words = new Date(`${day}T12:00:00Z`).toLocaleDateString('ar-SA-u-nu-latn-ca-gregory', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  if (today && day === today) return `اليوم ${words}`
  if (today && day === addDays(today, 1)) return `غداً ${words}`
  return words
}

// The text of the message (the approved WhatsApp template has the same words, with {{1}}…{{5}}).
export const TEMPLATE_TEXT = 'مرحباً {{1}}، معك {{2}}.\nشحنتك {{3}} ستصلك {{4}}.\nفضلاً أكّد عنوانك واختر الوقت المناسب لاستلامها من الرابط:\n{{5}}'
export const templateParams = ({ recipient, company, reference, day, link }) =>
  [recipient || 'عميلنا', company || 'شركة التوصيل', reference, day, link].map((x) => String(x ?? '').slice(0, 200))
export const confirmMessage = ({ recipient, company, store, reference, day, link }) =>
  `مرحباً ${recipient || ''}، معك ${company}.\n`
  + `شحنتك ${reference}${store ? ` من ${store}` : ''} ستصلك ${day}.\n`
  + `فضلاً أكّد عنوانك واختر الوقت المناسب لاستلامها من الرابط:\n${link}`

// Body of a template message for the Cloud API (POST /{phone-number-id}/messages).
export function templatePayload({ to, template, language, params }) {
  return {
    messaging_product: 'whatsapp', to, type: 'template',
    template: { name: template, language: { code: language }, components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] },
  }
}

// Stops of a day that have not had a confirmation message yet.
// city: one city or all; also the stops waiting to be planned (Pending, no day yet).
export const dueForConfirm = (deliveries, { day, city = null }) => deliveries.filter((x) =>
  (!city || x.city === city) && OPEN.includes(x.status) && x.phone && !x.confirmStatus
  && (x.day === day || (!x.day && x.status === 'Pending')))

// Stops that got a message, did not answer after `hours` and had no reminder yet (only for today or later).
export function dueForReminder(deliveries, messages, { now, hours }) {
  if (!hours) return []
  const reminded = new Set(messages.filter((m) => m.kind === 'reminder').map((m) => m.deliveryId))
  const { day: today } = riyadhNow(now)
  const before = now.getTime() - hours * 3600000
  return deliveries.filter((x) => OPEN.includes(x.status) && x.phone && x.confirmStatus === 'sent' && x.confirmToken
    && x.confirmSentAt && new Date(x.confirmSentAt).getTime() <= before && !reminded.has(x.id) && (!x.day || x.day >= today))
}

const quiet = (minutes) => minutes >= QUIET_FROM || minutes < QUIET_UNTIL

// What an automatic run does for one company now: the evening batch for tomorrow (from the send time
// until 21:00) and reminders (09:00–21:00).
export function autoPlan(org, deliveries, messages, now = new Date()) {
  const s = { ...DEFAULT_AUTO, ...org }
  const { day, minutes } = riyadhNow(now)
  if (!s.whatsappAuto || quiet(minutes)) return { day: addDays(day, 1), confirm: [], remind: [] }
  const tomorrow = addDays(day, 1)
  const confirm = minutes >= clockMin(s.whatsappSendTime) ? dueForConfirm(deliveries, { day: tomorrow }) : []
  const ids = new Set(confirm.map((x) => x.id))
  const remind = dueForReminder(deliveries, messages, { now, hours: Number(s.whatsappReminderHours) || 0 }).filter((x) => !ids.has(x.id))
  return { day: tomorrow, confirm, remind }
}

// Sends the messages and records them. repo: { markSent(id, token, at), log(rows) };
// send(payload) → { ok, id } or { ok: false, error }.
export async function sendBatch({ org, confirm = [], remind = [], repo, send, origin, now = new Date(), customers = new Map() }) {
  const s = { ...DEFAULT_AUTO, ...org }
  const company = org.legalName || org.name
  const { day: today } = riyadhNow(now)
  const at = now.toISOString()
  const jobs = [...confirm.map((d) => ['confirm', d]), ...remind.map((d) => ['reminder', d])]
  const result = { sent: 0, reminders: 0, failed: 0, errors: [] }
  const rows = []
  const run = async ([kind, d]) => {
    const to = waNumber(d.phone)
    const token = d.confirmToken || newToken()
    const row = { orgId: org.id, deliveryId: d.id, kind, toPhone: to || String(d.phone || ''), createdAt: at, updatedAt: at }
    if (!to) {
      rows.push({ ...row, status: 'failed', error: 'Invalid phone number' })
      result.failed++
      return
    }
    const params = templateParams({
      recipient: d.recipient, company: customers.get(d.customerId) ? `${company} (${customers.get(d.customerId)})` : company,
      reference: d.shipmentId || d.reference || d.id, day: dayText(d.day, today), link: `${origin}/c/${token}`,
    })
    let r
    try { r = await send(templatePayload({ to, template: s.whatsappTemplate, language: s.whatsappLanguage, params })) } catch (e) { r = { ok: false, error: e.message } }
    if (!r.ok) {
      rows.push({ ...row, status: 'failed', error: String(r.error || 'Not sent').slice(0, 300) })
      result.failed++
      result.errors.push(r.error)
      return
    }
    rows.push({ ...row, waId: r.id, status: 'sent' })
    if (kind === 'confirm') { await repo.markSent(d.id, token, at); result.sent++ } else result.reminders++
  }
  for (let i = 0; i < jobs.length; i += 5) await Promise.all(jobs.slice(i, i + 5).map(run))
  if (rows.length) await repo.log(rows)
  return result
}

// Calls the Cloud API. Returns { ok, id } or { ok: false, error }.
export async function cloudSend(payload, { token, phoneNumberId, fetch: f = fetch }) {
  const res = await f(`${GRAPH_API}/${phoneNumberId}/messages`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) return { ok: false, error: body?.error?.message || `HTTP ${res.status}` }
  return { ok: true, id: body?.messages?.[0]?.id }
}

// ----- webhook (Meta → us): delivery receipts and customers' replies -----

const RANK = { sent: 1, delivered: 2, read: 3, failed: 4 }
// A receipt may arrive out of order: never go back (read stays read), failed always wins.
export const nextStatus = (current, incoming) => ((RANK[incoming] || 0) > (RANK[current] || 0) ? incoming : current)

export function parseWebhook(body) {
  const statuses = []
  const replies = []
  for (const entry of body?.entry || []) {
    for (const change of entry.changes || []) {
      const v = change.value || {}
      for (const s of v.statuses || []) {
        if (!RANK[s.status]) continue
        statuses.push({ waId: s.id, status: s.status, error: s.errors?.[0]?.title || s.errors?.[0]?.message || null, to: s.recipient_id })
      }
      for (const m of v.messages || []) {
        const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? (m.type === 'location' ? '📍' : `[${m.type}]`)
        replies.push({ waId: m.id, from: m.from, text: String(text).slice(0, 1000), at: new Date(Number(m.timestamp) * 1000 || Date.now()).toISOString() })
      }
    }
  }
  return { statuses, replies }
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
// Checks Meta's X-Hub-Signature-256 header (HMAC-SHA256 of the raw body with the app secret).
export async function verifySignature(rawBody, header, appSecret) {
  if (!appSecret || !header?.startsWith('sha256=')) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const want = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)))
  const got = header.slice(7)
  if (got.length !== want.length) return false
  let diff = 0
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i)
  return diff === 0
}

// Applies a webhook. repo: { messagesByWaId(ids) → [{ waId, status }], setStatus(waId, status, error),
// lastMessageTo(phone) → { orgId, deliveryId } | null, log(rows) }.
export async function applyWebhook(body, repo, now = new Date()) {
  const { statuses, replies } = parseWebhook(body)
  if (statuses.length) {
    const current = new Map((await repo.messagesByWaId(statuses.map((s) => s.waId))).map((m) => [m.waId, m.status]))
    for (const s of statuses) {
      if (!current.has(s.waId)) continue
      const next = nextStatus(current.get(s.waId), s.status)
      if (next !== current.get(s.waId)) { await repo.setStatus(s.waId, next, next === 'failed' ? s.error : null); current.set(s.waId, next) }
    }
  }
  const rows = []
  for (const r of replies) {
    const last = await repo.lastMessageTo(r.from)
    if (!last) continue
    rows.push({ orgId: last.orgId, deliveryId: last.deliveryId, kind: 'reply', toPhone: r.from, waId: r.waId, status: 'received', body: r.text, createdAt: r.at, updatedAt: now.toISOString() })
  }
  if (rows.length) await repo.log(rows)
  return { statuses: statuses.length, replies: rows.length }
}
