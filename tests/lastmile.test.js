import { describe, it, expect } from 'vitest'
import {
  STANDARD_DISTRICTS, DEPOTS, km, districtStats, noAnswerRate, districtProfiles, makeZones, planDay, routeTimes, retrySlot,
  minutesAfterStart, clockAt, nextDay, attemptsOn, DEFAULT_SETTINGS,
} from '../src/data/lastmile.js'
import { seedDeliveries } from '../src/data/mock.js'

const ruh = STANDARD_DISTRICTS.filter((d) => d.city === 'Riyadh')
const stops = (perDistrict, list = ruh) => list.flatMap((d) => Array.from({ length: perDistrict }, (_, i) => ({ id: `${d.id}#${i}`, districtId: d.id })))

describe('last-mile delivery', () => {
  it('measures distances and history', () => {
    expect(km(DEPOTS.Riyadh, DEPOTS.Riyadh)).toBe(0)
    expect(km([24.6, 46.8], [24.7, 46.8])).toBeCloseTo(11.1, 0)
    const stats = districtStats([
      { districtId: 'A', attempts: [{ result: 'no_answer' }, { result: 'delivered' }] },
      { districtId: 'A', attempts: [{ result: 'delivered' }] },
      { districtId: 'A', attempts: [] },
    ])
    expect(stats.get('A')).toEqual({ deliveries: 2, firstOk: 1, attempts: 3, noAnswer: 1, delivered: 2 })
    expect(noAnswerRate(undefined)).toBeCloseTo(0.1)
    expect(noAnswerRate(stats.get('A'))).toBeCloseTo(1.5 / 8)
  })

  it('ranks districts by ease: hard access and customers who do not answer make a district hard', () => {
    const p = districtProfiles(STANDARD_DISTRICTS, seedDeliveries, 'Riyadh')
    expect(p).toHaveLength(ruh.length)
    const by = Object.fromEntries(p.map((x) => [x.district.id, x]))
    expect(by['RUH-DQ'].ease).toBe('hard')
    expect(by['RUH-DQ'].noAnswer).toBeGreaterThan(by['RUH-MALAZ'].noAnswer)
    expect(by['RUH-AZIZIYAH'].ease).toBe('easy') // near the warehouse, easy access
    expect(new Set(p.map((x) => x.ease))).toEqual(new Set(['easy', 'normal', 'hard']))
  })

  it('splits the city into zones of neighbouring districts', () => {
    const p = districtProfiles(STANDARD_DISTRICTS, [], 'Riyadh')
    const zones = makeZones(p, 3)
    expect(zones).toHaveLength(3)
    const ids = zones.flatMap((z) => z.profiles.map((x) => x.district.id))
    expect(new Set(ids).size).toBe(ruh.length)
    for (const z of zones) expect(z.profiles.length).toBeGreaterThan(0)
  })

  it('plans every stop when drivers have the time, each route within the shift', () => {
    const plan = planDay({ city: 'Riyadh', districts: STANDARD_DISTRICTS, deliveries: stops(2), drivers: ['A', 'B', 'C'] })
    expect(plan.unplanned).toEqual([])
    expect(plan.routes.reduce((n, r) => n + r.stops.length, 0)).toBe(ruh.length * 2)
    for (const r of plan.routes) expect(r.minutes).toBeLessThanOrEqual(DEFAULT_SETTINGS.shiftMinutes)
    // stops of one district follow each other
    for (const r of plan.routes) {
      const seen = new Set()
      r.stops.forEach((s, i) => {
        if (i && r.stops[i - 1].districtId !== s.districtId) expect(seen.has(s.districtId)).toBe(false)
        seen.add(s.districtId)
      })
    }
  })

  it('fits as many stops as possible into a short shift, dropping the most expensive first', () => {
    const settings = { ...DEFAULT_SETTINGS, shiftMinutes: 180 }
    const deliveries = [...stops(4, ruh.filter((d) => ['RUH-AZIZIYAH', 'RUH-SHIFA', 'RUH-MALAZ'].includes(d.id))), ...stops(2, ruh.filter((d) => d.id === 'RUH-QIRAWAN'))]
    const plan = planDay({ city: 'Riyadh', districts: STANDARD_DISTRICTS, deliveries, drivers: ['A'], settings })
    const planned = plan.routes[0].stops
    expect(plan.routes[0].minutes).toBeLessThanOrEqual(180)
    expect(planned.length + plan.unplanned.length).toBe(deliveries.length)
    expect(plan.unplanned.length).toBeGreaterThan(0)
    // The far district (Al Qirawan, north) goes before the cheap ones near the warehouse.
    expect(plan.unplanned.every((u) => u.id.startsWith('RUH-QIRAWAN') || u.reason === 'capacity')).toBe(true)
    expect(planned.filter((s) => s.districtId === 'RUH-AZIZIYAH')).toHaveLength(4)
  })

  it('starts the day with districts where customers often do not answer', () => {
    const history = Array.from({ length: 20 }, (_, i) => ({ districtId: 'RUH-SHIFA', attempts: [{ result: i % 2 ? 'delivered' : 'no_answer' }] }))
    const deliveries = stops(2, ruh.filter((d) => ['RUH-AZIZIYAH', 'RUH-SHIFA', 'RUH-MALAZ'].includes(d.id)))
    const plan = planDay({ city: 'Riyadh', districts: STANDARD_DISTRICTS, deliveries, history, drivers: ['A'] })
    expect(plan.routes[0].stops[0].districtId).toBe('RUH-SHIFA')
  })

  it('stops without a district or without drivers are not planned', () => {
    const plan = planDay({ city: 'Riyadh', districts: STANDARD_DISTRICTS, deliveries: [{ id: 'x', districtId: null }, { id: 'y', districtId: 'RUH-MALAZ' }], drivers: [] })
    expect(plan.unplanned).toEqual([{ id: 'x', reason: 'no-district' }, { id: 'y', reason: 'no-driver' }])
  })

  it('puts a second visit back on the route after the waiting time, or not at all when the shift is over', () => {
    const p = districtProfiles(STANDARD_DISTRICTS, [], 'Riyadh')
    const remaining = stops(1, ruh.filter((d) => ['RUH-MALAZ', 'RUH-RAWDAH', 'RUH-NASEEM', 'RUH-OLAYA'].includes(d.id)))
    const stop = { id: 'r', districtId: 'RUH-AZIZIYAH' }
    const i = retrySlot({ city: 'Riyadh', districts: STANDARD_DISTRICTS, remaining, stop, from: 'RUH-AZIZIYAH', nowMin: 60, notBeforeMin: 180 })
    expect(i).toBeGreaterThanOrEqual(0)
    const seq = [...remaining.slice(0, i), { ...stop, notBefore: 180, secondVisit: true }, ...remaining.slice(i)]
    expect(routeTimes('Riyadh', seq, p, { from: 'RUH-AZIZIYAH', start: 60 }).eta[i]).toBeGreaterThanOrEqual(180)
    expect(retrySlot({ city: 'Riyadh', districts: STANDARD_DISTRICTS, remaining, stop, from: 'RUH-AZIZIYAH', nowMin: 400, notBeforeMin: 520 })).toBe(-1)
  })

  it('handles shift times and days', () => {
    expect(minutesAfterStart(new Date('2026-12-15T09:30:00'), '08:00')).toBe(90)
    expect(clockAt(90, '08:00')).toBe('09:30')
    expect(nextDay('2026-12-31')).toBe('2027-01-01')
    const d = { attempts: [{ at: new Date('2026-12-15T10:00:00').toISOString() }, { at: new Date('2026-12-14T10:00:00').toISOString() }] }
    expect(attemptsOn(d, '2026-12-15')).toHaveLength(1)
  })
})
