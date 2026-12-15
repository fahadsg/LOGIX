// Last-mile delivery in Riyadh, Jeddah and Dammam: districts ranked by how easy they are to deliver to,
// delivery zones per driver, day routes that fit as many deliveries as possible into each driver's shift,
// and a same-day second visit when the customer does not answer.
//
// Time model (minutes): driving = straight-line km × road factor ÷ city speed; each stop takes a base time
// plus extra for hard access (gates, parking, finding the door); a no-answer costs the stop time again plus
// a short detour when the driver comes back later the same day.

export const LASTMILE_CITIES = ['Riyadh', 'Jeddah', 'Dammam']
// Where routes start and end (the city warehouse).
export const DEPOTS = { Riyadh: [24.6, 46.8], Jeddah: [21.37, 39.22], Dammam: [26.37, 50.12] }
export const ACCESS = ['easy', 'normal', 'hard']
export const ACCESS_MIN = { easy: 0, normal: 3, hard: 8 }
export const STOP_MIN = 5 // hand-over at the door
export const HOP_MIN = 2 // between two stops in the same district
export const RETURN_DETOUR_MIN = 8 // extra driving to come back to a district later the same day
const SPEED_KMH = 28
const ROAD_FACTOR = 1.35
export const DEFAULT_SETTINGS = { retryMinutes: 120, shiftMinutes: 480, maxAttempts: 2, startTime: '08:00' }
export const DELIVERY_STATUSES = ['Pending', 'Assigned', 'NoAnswer', 'Delivered', 'Cancelled']
export const OPEN_DELIVERY = ['Pending', 'Assigned', 'NoAnswer']

export const settingsOf = (org) => ({
  retryMinutes: Number(org?.deliveryRetryMinutes) || DEFAULT_SETTINGS.retryMinutes,
  shiftMinutes: Number(org?.deliveryShiftMinutes) || DEFAULT_SETTINGS.shiftMinutes,
  maxAttempts: Number(org?.deliveryMaxAttempts) || DEFAULT_SETTINGS.maxAttempts,
  startTime: org?.deliveryStartTime || DEFAULT_SETTINGS.startTime,
})

const rad = (x) => (x * Math.PI) / 180
export function km([lat1, lng1], [lat2, lng2]) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}
export const driveMin = (a, b) => (km(a, b) * ROAD_FACTOR / SPEED_KMH) * 60
const pos = (d) => [d.lat, d.lng]
// Compass bearing from a to b, 0-360 (0 = north).
export function bearing([lat1, lng1], [lat2, lng2]) {
  const y = Math.sin(rad(lng2 - lng1)) * Math.cos(rad(lat2))
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lng2 - lng1))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}
export const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
export const compassOf = (deg) => COMPASS[Math.round(deg / 45) % 8]

// ── history: per district, how often the first visit succeeds and how often nobody answers.
export function districtStats(deliveries) {
  const m = new Map()
  for (const d of deliveries) {
    const a = d.attempts || []
    if (!d.districtId || !a.length) continue
    const s = m.get(d.districtId) || { deliveries: 0, firstOk: 0, attempts: 0, noAnswer: 0, delivered: 0 }
    s.deliveries++
    s.attempts += a.length
    s.noAnswer += a.filter((x) => x.result === 'no_answer').length
    if (a[0].result === 'delivered') s.firstOk++
    if (a.some((x) => x.result === 'delivered')) s.delivered++
    m.set(d.districtId, s)
  }
  return m
}
// No-answer rate, pulled towards 10% while a district has little history.
export const noAnswerRate = (s) => ((s?.noAnswer || 0) + 0.5) / ((s?.attempts || 0) + 5)
export const firstTimeRate = (s) => (s?.deliveries ? s.firstOk / s.deliveries : null)

// Expected minutes a stop in this district takes, including the chance of a second visit.
export function stopCost(district, stats) {
  const base = STOP_MIN + (ACCESS_MIN[district.access] ?? ACCESS_MIN.normal)
  const p = noAnswerRate(stats)
  return base + p * (base + RETURN_DETOUR_MIN)
}

// How easy a district is: expected minutes per delivered shipment, counting a share of the drive from the
// warehouse (a driver usually serves several stops per visit). Classes are relative within the city.
export function districtProfiles(districts, deliveries, city) {
  const depot = DEPOTS[city]
  const stats = districtStats(deliveries)
  const list = districts.filter((d) => d.city === city).map((d) => {
    const s = stats.get(d.id)
    const drive = driveMin(depot, pos(d))
    const cost = stopCost(d, s)
    return {
      district: d, stats: s, drive, stopCost: cost, noAnswer: noAnswerRate(s), firstTime: firstTimeRate(s),
      bearing: bearing(depot, pos(d)), score: cost + drive / 6,
    }
  })
  const sorted = [...list].sort((a, b) => a.score - b.score)
  sorted.forEach((p, i) => { p.ease = i < sorted.length / 3 ? 'easy' : i < (2 * sorted.length) / 3 ? 'normal' : 'hard' })
  return list
}

// ── zones: split the city into k sectors around the warehouse with about the same expected work each.
// weight(profile) is the work in a district (e.g. its open stops × stop cost); empty districts weigh a little
// so every district still belongs to a zone.
export function makeZones(profiles, k, weight = () => 1) {
  if (!profiles.length || k < 1) return []
  const byAngle = [...profiles].sort((a, b) => a.bearing - b.bearing)
  // Start the sweep after the widest angular gap so a zone never wraps around an empty side of the city.
  let gapAt = 0
  let gap = -1
  byAngle.forEach((p, i) => {
    const next = byAngle[(i + 1) % byAngle.length]
    const g = (next.bearing - p.bearing + 360) % 360 || 360
    if (g > gap) { gap = g; gapAt = (i + 1) % byAngle.length }
  })
  const ring = [...byAngle.slice(gapAt), ...byAngle.slice(0, gapAt)]
  const w = ring.map((p) => Math.max(weight(p), 0.01))
  const total = w.reduce((a, b) => a + b, 0)
  const zones = []
  let cur = []
  let acc = 0
  ring.forEach((p, i) => {
    cur.push(p)
    acc += w[i]
    const left = ring.length - i - 1
    const zonesLeft = k - zones.length - 1
    if (zonesLeft > 0 && (acc >= (total * (zones.length + 1)) / k || left === zonesLeft)) { zones.push(cur); cur = [] }
  })
  if (cur.length) zones.push(cur)
  return zones.map((list, i) => {
    const mid = list.reduce((s, p) => s + Math.sin(rad(p.bearing)), 0)
    const midC = list.reduce((s, p) => s + Math.cos(rad(p.bearing)), 0)
    return { index: i + 1, direction: compassOf(((Math.atan2(mid, midC) * 180) / Math.PI + 360) % 360), profiles: list }
  })
}

// ── routes
// Minutes for a route: depot → districts in order (stops in a district one after another) → depot.
// Returns per-stop arrival (minutes after the shift starts) and the total, with the expected re-visits reserved.
// from / start: where the driver is and when (minutes after the shift start); defaults: the warehouse at the start.
export function routeTimes(city, stops, profiles, { from = null, start = 0 } = {}) {
  const prof = new Map(profiles.map((p) => [p.district.id, p]))
  let at = from ? pos(prof.get(from)?.district || { lat: DEPOTS[city][0], lng: DEPOTS[city][1] }) : DEPOTS[city]
  let t = start
  let reserve = 0
  const eta = []
  let prevDistrict = from
  for (const s of stops) {
    const p = prof.get(s.districtId)
    const here = p ? pos(p.district) : at
    t += prevDistrict === s.districtId ? (eta.length || from ? HOP_MIN : 0) : driveMin(at, here)
    if (s.notBefore != null && t < s.notBefore) t = s.notBefore // a second visit waits for its time
    eta.push(t)
    const base = STOP_MIN + (ACCESS_MIN[p?.district.access] ?? ACCESS_MIN.normal)
    t += base
    if (!s.secondVisit) reserve += (p?.noAnswer ?? 0.1) * (base + RETURN_DETOUR_MIN)
    at = here
    prevDistrict = s.districtId
  }
  const back = stops.length || from ? driveMin(at, DEPOTS[city]) : 0
  return { eta, minutes: t + back + reserve, driving: t + back, reserve }
}

// Order the districts of one driver: those where customers often don't answer come first (so there is time
// to come back the same day), then the nearest next district each time.
function orderDistricts(city, groups) {
  const out = []
  let at = DEPOTS[city]
  const take = (pool) => {
    while (pool.length) {
      pool.sort((a, b) => driveMin(at, pos(a.profile.district)) - driveMin(at, pos(b.profile.district)))
      const g = pool.shift()
      out.push(g)
      at = pos(g.profile.district)
    }
  }
  take(groups.filter((g) => g.profile.noAnswer >= 0.2))
  take(groups.filter((g) => g.profile.noAnswer < 0.2))
  return out
}
const flatten = (groups) => groups.flatMap((g) => g.stops)

// ── delivery time windows the customer can choose when confirming (clock times).
export const WINDOWS = { morning: ['08:00', '12:00'], afternoon: ['12:00', '16:00'], evening: ['16:00', '20:00'] }
export const TIME_WINDOWS = ['morning', 'afternoon', 'evening', 'any']
const clockMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }
// A window as minutes after the shift start ([from, to]); null for 'any' or none.
export function windowRange(w, startTime = DEFAULT_SETTINGS.startTime) {
  if (!WINDOWS[w]) return null
  const s0 = clockMin(startTime)
  return [clockMin(WINDOWS[w][0]) - s0, clockMin(WINDOWS[w][1]) - s0]
}
// The windows a customer may pick: those that overlap the driver's shift.
export function windowsFor(settings = DEFAULT_SETTINGS) {
  return Object.keys(WINDOWS).filter((w) => {
    const [a, b] = windowRange(w, settings.startTime)
    return b > 0 && a < settings.shiftMinutes
  })
}
// A stop with its time window applied: the driver arrives no earlier than the window start.
export function withWindow(stop, settings = DEFAULT_SETTINGS) {
  const r = windowRange(stop.timeWindow, settings.startTime)
  if (!r) return stop
  const notBefore = Math.max(stop.notBefore ?? 0, r[0], 0)
  return { ...stop, notBefore, latest: r[1] }
}
export const isConfirmed = (d) => d.confirmStatus === 'confirmed'

// The driver's order of stops: districts in route order, and within that the customers' time windows,
// morning first. Stops without a window go with the first window of their district (or the morning).
export function sequence(groups, settings = DEFAULT_SETTINGS) {
  const windowed = groups.some((g) => g.stops.some((x) => WINDOWS[x.timeWindow]))
  if (!windowed) return flatten(groups)
  const phases = Object.keys(WINDOWS)
  const out = []
  for (const ph of phases) {
    for (const g of groups) {
      const own = phases.find((x) => g.stops.some((st) => st.timeWindow === x)) || phases[0]
      for (const st of g.stops) if (st.timeWindow === ph || (!WINDOWS[st.timeWindow] && own === ph)) out.push(withWindow(st, settings))
    }
  }
  return out
}

// Plans one city's day. deliveries: open stops to plan (each { id, districtId, ... }); drivers: driver ids.
// Fills each driver up to the shift, dropping the most expensive stops first when a zone is too big, then
// moves dropped stops to drivers with time left. Returns { routes: [{ driverId, zone, stops, eta, minutes }],
// unplanned: [{ id, reason }], profiles, zones }.
// startMin: minutes after the shift start when the routes begin (later than 0 when planning during the day).
export function planDay({ city, districts, deliveries, history = [], drivers, settings = DEFAULT_SETTINGS, startMin = 0 }) {
  const profiles = districtProfiles(districts, history, city)
  const prof = new Map(profiles.map((p) => [p.district.id, p]))
  const unplanned = []
  const open = []
  for (const d of deliveries) {
    if (!prof.has(d.districtId)) unplanned.push({ id: d.id, reason: 'no-district' })
    else open.push(d)
  }
  if (!drivers.length) return { routes: [], unplanned: [...unplanned, ...open.map((d) => ({ id: d.id, reason: 'no-driver' }))], profiles, zones: [] }

  const count = new Map()
  for (const d of open) count.set(d.districtId, (count.get(d.districtId) || 0) + 1)
  const zones = makeZones(profiles, drivers.length, (p) => (count.get(p.district.id) || 0) * p.stopCost + (count.get(p.district.id) ? p.drive / 3 : 0))
  const zoneOf = new Map(zones.flatMap((z) => z.profiles.map((p) => [p.district.id, z.index])))
  const shift = settings.shiftMinutes

  const routes = zones.map((z, i) => {
    // Confirmed stops first in each district, so the unconfirmed ones are the first to drop when time runs out.
    const groups = z.profiles.map((p) => ({ profile: p, stops: open.filter((d) => d.districtId === p.district.id).sort((a, b) => isConfirmed(b) - isConfirmed(a)) })).filter((g) => g.stops.length)
    return { driverId: drivers[i], zone: z, groups: orderDistricts(city, groups) }
  })
  for (let i = zones.length; i < drivers.length; i++) routes.push({ driverId: drivers[i], zone: null, groups: [] })

  const timeOf = (r) => routeTimes(city, sequence(r.groups, settings), profiles, { start: startMin }).minutes
  const pool = []
  // Too much work: drop stops where each delivery costs the most until the route fits.
  for (const r of routes) {
    while (r.groups.length && timeOf(r) > shift) {
      const unsure = (g) => (isConfirmed(g.stops.at(-1)) ? 0 : 1)
      const worst = [...r.groups].sort((a, b) => unsure(b) - unsure(a) || (b.profile.stopCost + (b.stops.length === 1 ? b.profile.drive : 0))
        - (a.profile.stopCost + (a.stops.length === 1 ? a.profile.drive : 0)))[0]
      pool.push({ stop: worst.stops.pop(), profile: worst.profile })
      if (!worst.stops.length) r.groups.splice(r.groups.indexOf(worst), 1)
    }
  }
  // Cheapest stops first: give each to the driver whose route grows least and still fits.
  pool.sort((a, b) => isConfirmed(b.stop) - isConfirmed(a.stop) || a.profile.stopCost - b.profile.stopCost)
  for (const { stop, profile } of pool) {
    let best = null
    for (const r of routes) {
      const before = timeOf(r)
      const g = r.groups.find((x) => x.profile.district.id === profile.district.id)
      if (g) g.stops.push(stop); else r.groups.push({ profile, stops: [stop] })
      if (!g) r.groups = orderDistricts(city, r.groups)
      const after = timeOf(r)
      if (after <= shift && (!best || after - before < best.cost)) best = { r, cost: after - before }
      // undo
      const h = r.groups.find((x) => x.profile.district.id === profile.district.id)
      h.stops.pop()
      if (!h.stops.length) r.groups.splice(r.groups.indexOf(h), 1)
    }
    if (!best) { unplanned.push({ id: stop.id, reason: 'capacity' }); continue }
    const g = best.r.groups.find((x) => x.profile.district.id === profile.district.id)
    if (g) g.stops.push(stop); else { best.r.groups.push({ profile, stops: [stop] }); best.r.groups = orderDistricts(city, best.r.groups) }
  }

  return {
    zones,
    zoneOf,
    profiles,
    unplanned,
    routes: routes.map((r) => {
      const stops = sequence(r.groups, settings)
      const t = routeTimes(city, stops, profiles, { start: startMin })
      return { driverId: r.driverId, zone: r.zone, stops, eta: t.eta, minutes: t.minutes, late: stops.filter((x, i) => x.latest != null && t.eta[i] > x.latest).map((x) => x.id) }
    }),
  }
}

// ── the same day: where a stop whose customer did not answer fits back into the driver's remaining route.
// remaining: the driver's other stops still to do, in order; from: the district the driver is in now.
// nowMin / notBeforeMin: minutes after the shift start. Returns the index in `remaining` to insert at
// (the cheapest place at or after the earliest retry time), or -1 if it no longer fits in the shift.
export function retrySlot({ city, districts, history = [], remaining: rest, stop, from, nowMin, notBeforeMin, settings = DEFAULT_SETTINGS }) {
  const profiles = districtProfiles(districts, history, city)
  const remaining = rest.map((x) => withWindow(x, settings))
  let best = -1
  let bestMin = Infinity
  for (let i = 0; i <= remaining.length; i++) {
    const seq = [...remaining.slice(0, i), { ...withWindow(stop, settings), notBefore: Math.max(notBeforeMin, withWindow(stop, settings).notBefore ?? 0), secondVisit: true }, ...remaining.slice(i)]
    const { minutes } = routeTimes(city, seq, profiles, { from, start: nowMin })
    if (minutes <= settings.shiftMinutes && minutes < bestMin - 1e-9) { bestMin = minutes; best = i }
  }
  return best
}

// Minutes after the shift start for a time today ('08:00' start).
export function minutesAfterStart(date, startTime = DEFAULT_SETTINGS.startTime) {
  const [h, m] = startTime.split(':').map(Number)
  return date.getHours() * 60 + date.getMinutes() - (h * 60 + m)
}
export function clockAt(minutes, startTime = DEFAULT_SETTINGS.startTime) {
  const [h, m] = startTime.split(':').map(Number)
  const t = Math.round(h * 60 + m + minutes)
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

// Attempts made on a given day (YYYY-MM-DD, local).
export const attemptsOn = (d, day) => (d.attempts || []).filter((a) => localDay(a.at) === day)
export const localDay = (iso) => {
  const x = new Date(iso)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
export const nextDay = (day) => {
  const x = new Date(`${day}T12:00:00`)
  x.setDate(x.getDate() + 1)
  return localDay(x.toISOString())
}

// Districts of Riyadh, Jeddah and Dammam with approximate centre points. Access: how hard it usually is to
// reach the door (gated compounds, narrow streets, parking). Dispatchers can change it.
export const STANDARD_DISTRICTS = [
  // Riyadh
  ['RUH-OLAYA', 'Riyadh', 'Al Olaya', 'العليا', 24.69, 46.685, 'normal'],
  ['RUH-MALAZ', 'Riyadh', 'Al Malaz', 'الملز', 24.66, 46.73, 'easy'],
  ['RUH-MURABBA', 'Riyadh', 'Al Murabba', 'المربع', 24.645, 46.71, 'normal'],
  ['RUH-SULAIMANIYAH', 'Riyadh', 'Al Sulaimaniyah', 'السليمانية', 24.705, 46.7, 'normal'],
  ['RUH-WURUD', 'Riyadh', 'Al Wurud', 'الورود', 24.725, 46.675, 'easy'],
  ['RUH-NAKHEEL', 'Riyadh', 'Al Nakheel', 'النخيل', 24.745, 46.64, 'easy'],
  ['RUH-YASMIN', 'Riyadh', 'Al Yasmin', 'الياسمين', 24.83, 46.64, 'easy'],
  ['RUH-NARJIS', 'Riyadh', 'Al Narjis', 'النرجس', 24.86, 46.665, 'normal'],
  ['RUH-MALQA', 'Riyadh', 'Al Malqa', 'الملقا', 24.81, 46.6, 'easy'],
  ['RUH-HITTIN', 'Riyadh', 'Hittin', 'حطين', 24.765, 46.6, 'normal'],
  ['RUH-QIRAWAN', 'Riyadh', 'Al Qirawan', 'القيروان', 24.86, 46.58, 'normal'],
  ['RUH-RAWDAH', 'Riyadh', 'Al Rawdah', 'الروضة', 24.735, 46.765, 'easy'],
  ['RUH-NASEEM', 'Riyadh', 'Al Naseem', 'النسيم', 24.73, 46.83, 'normal'],
  ['RUH-SHIFA', 'Riyadh', 'Al Shifa', 'الشفا', 24.55, 46.71, 'normal'],
  ['RUH-AZIZIYAH', 'Riyadh', 'Al Aziziyah', 'العزيزية', 24.58, 46.76, 'easy'],
  ['RUH-SUWAIDI', 'Riyadh', 'Al Suwaidi', 'السويدي', 24.61, 46.65, 'normal'],
  ['RUH-DQ', 'Riyadh', 'Diplomatic Quarter', 'الحي الدبلوماسي', 24.68, 46.625, 'hard'],
  // Jeddah
  ['JED-BALAD', 'Jeddah', 'Al Balad', 'البلد', 21.485, 39.185, 'hard'],
  ['JED-HAMRA', 'Jeddah', 'Al Hamra', 'الحمراء', 21.52, 39.165, 'normal'],
  ['JED-AZIZIYAH', 'Jeddah', 'Al Aziziyah', 'العزيزية', 21.55, 39.2, 'easy'],
  ['JED-RAWDAH', 'Jeddah', 'Al Rawdah', 'الروضة', 21.56, 39.15, 'easy'],
  ['JED-FAISALIYAH', 'Jeddah', 'Al Faisaliyah', 'الفيصلية', 21.565, 39.18, 'easy'],
  ['JED-SAFA', 'Jeddah', 'Al Safa', 'الصفا', 21.58, 39.21, 'easy'],
  ['JED-ZAHRA', 'Jeddah', 'Al Zahra', 'الزهراء', 21.585, 39.13, 'normal'],
  ['JED-SALAMAH', 'Jeddah', 'Al Salamah', 'السلامة', 21.6, 39.15, 'easy'],
  ['JED-SAMER', 'Jeddah', 'Al Samer', 'السامر', 21.6, 39.24, 'normal'],
  ['JED-SHATI', 'Jeddah', 'Al Shati', 'الشاطئ', 21.6, 39.11, 'normal'],
  ['JED-NAEEM', 'Jeddah', 'Al Naeem', 'النعيم', 21.62, 39.15, 'easy'],
  ['JED-MARWAH', 'Jeddah', 'Al Marwah', 'المروة', 21.62, 39.2, 'easy'],
  ['JED-OBHUR', 'Jeddah', 'Obhur', 'أبحر', 21.72, 39.1, 'hard'],
  // Dammam
  ['DMM-FAISALIYAH', 'Dammam', 'Al Faisaliyah', 'الفيصلية', 26.42, 50.05, 'easy'],
  ['DMM-MURAIKABAT', 'Dammam', 'Al Muraikabat', 'المريكبات', 26.43, 50.08, 'normal'],
  ['DMM-JALAWIYAH', 'Dammam', 'Al Jalawiyah', 'الجلوية', 26.43, 50.1, 'normal'],
  ['DMM-BADIYAH', 'Dammam', 'Al Badiyah', 'البادية', 26.44, 50.11, 'easy'],
  ['DMM-NAKHEEL', 'Dammam', 'Al Nakheel', 'النخيل', 26.44, 50.06, 'easy'],
  ['DMM-SHATI', 'Dammam', 'Al Shati', 'الشاطئ', 26.46, 50.12, 'normal'],
  ['DMM-UHUD', 'Dammam', 'Uhud', 'أحد', 26.4, 50.06, 'easy'],
  ['DMM-SHULAH', 'Dammam', 'Ash Shulah', 'الشعلة', 26.39, 50.03, 'normal'],
  ['DMM-RAKAH', 'Dammam', 'Al Rakah', 'الراكة', 26.35, 50.2, 'normal'],
  ['DMM-HAMRA', 'Dammam', 'Al Hamra', 'الحمراء', 26.43, 50.03, 'easy'],
].map(([id, city, name, nameAr, lat, lng, access]) => ({ id, city, name, nameAr, lat, lng, access }))

// ── customer confirmation (sent by WhatsApp): a private link per stop.
export function newToken() {
  const bytes = new Uint8Array(18)
  globalThis.crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
// Phone number in the international form wa.me needs (Saudi numbers: 05x… or 5x… become 9665x…).
export function waNumber(phone) {
  let d = String(phone || '').replace(/[^\d]/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.startsWith('05') && d.length === 10) d = `966${d.slice(1)}`
  else if (d.startsWith('5') && d.length === 9) d = `966${d}`
  return d.length >= 11 ? d : null
}
export const confirmMessage = ({ recipient, company, store, reference, day, link }) =>
  `مرحباً ${recipient || ''}، معك ${company}.\n`
  + `شحنتك ${reference}${store ? ` من ${store}` : ''} ستصلك ${day}.\n`
  + `فضلاً أكّد عنوانك واختر الوقت المناسب لاستلامها من الرابط:\n${link}`
export const waLink = (phone, text) => {
  const n = waNumber(phone)
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null
}
