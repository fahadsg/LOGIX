// The customer's side of a delivery confirmation (the link sent by WhatsApp). No sign-in: the link's token
// is the key. Supabase: database functions that only touch the stop with that token. Demo: this browser's data.
import { supabase, isDemo } from '../lib/supabase.js'
import { LOCAL_KEY, seedState } from './backend.js'
import { TIME_WINDOWS, settingsOf, localDay } from './lastmile.js'

const OPEN = ['Pending', 'Assigned', 'NoAnswer']
const readDemo = () => {
  try { const raw = localStorage.getItem(LOCAL_KEY); if (raw) return { ...seedState(), ...JSON.parse(raw) } } catch { /* fall through */ }
  return seedState()
}
const writeDemo = (d) => localStorage.setItem(LOCAL_KEY, JSON.stringify(d))

// { id, reference, recipient, address, city, district, districtAr, day, status, confirmStatus, timeWindow, note,
//   hasLocation, company, store, startTime, shiftMinutes } or null when the link is not valid.
export async function loadByToken(token) {
  if (!token || token.length < 20) return null
  if (!isDemo) {
    const { data, error } = await supabase.rpc('delivery_by_token', { p_token: token })
    if (error) throw new Error(error.message)
    return data || null
  }
  const d = readDemo()
  const x = (d.deliveries || []).find((y) => y.confirmToken === token)
  if (!x) return null
  const org = d.organizations[0] || {}
  const dist = (d.districts || []).find((y) => y.id === x.districtId)
  const s = settingsOf(org)
  return {
    id: x.id, reference: x.shipmentId || x.reference, recipient: x.recipient, address: x.address, city: x.city,
    district: dist?.name || null, districtAr: dist?.nameAr || null, day: x.day, status: x.status, confirmStatus: x.confirmStatus,
    timeWindow: x.timeWindow, note: x.customerNote, hasLocation: x.locationLat != null,
    company: org.legalName || org.name, store: d.customers.find((c) => c.id === x.customerId)?.name, startTime: s.startTime, shiftMinutes: s.shiftMinutes,
  }
}

const check = (ok, msg) => { if (!ok) throw new Error(msg) }

export async function confirmByToken(token, { address, lat, lng, timeWindow, note }) {
  check(TIME_WINDOWS.includes(timeWindow), 'Choose a delivery time')
  check(!note || note.length <= 300, 'The note is too long')
  if (!isDemo) {
    const { error } = await supabase.rpc('confirm_delivery', { p_token: token, p_address: address || null, p_lat: lat ?? null, p_lng: lng ?? null, p_window: timeWindow, p_note: note || null })
    if (error) throw new Error(error.message)
    return
  }
  const d = readDemo()
  const x = (d.deliveries || []).find((y) => y.confirmToken === token)
  check(x && OPEN.includes(x.status), 'This link is no longer valid')
  Object.assign(x, {
    address: address?.trim() || x.address, locationLat: lat ?? x.locationLat ?? null, locationLng: lng ?? x.locationLng ?? null,
    timeWindow, customerNote: note?.trim() || null, confirmStatus: 'confirmed', confirmedAt: new Date().toISOString(),
  })
  writeDemo(d)
}

// Not at home on that day: deliver on another day (tomorrow up to 14 days ahead).
export async function postponeByToken(token, day) {
  const today = localDay(new Date().toISOString())
  const limit = new Date(); limit.setDate(limit.getDate() + 14)
  check(day > today && day <= localDay(limit.toISOString()), 'Choose a day in the next two weeks')
  if (!isDemo) {
    const { error } = await supabase.rpc('postpone_delivery', { p_token: token, p_day: day })
    if (error) throw new Error(error.message)
    return
  }
  const d = readDemo()
  const x = (d.deliveries || []).find((y) => y.confirmToken === token)
  check(x && OPEN.includes(x.status), 'This link is no longer valid')
  Object.assign(x, { day, status: 'Pending', driverId: null, seq: null, nextAttemptAt: null, confirmStatus: 'postponed', confirmedAt: new Date().toISOString() })
  writeDemo(d)
}
