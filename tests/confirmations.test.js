import { describe, it, expect } from 'vitest'
import {
  STANDARD_DISTRICTS, windowRange, windowsFor, withWindow, sequence, planDay, newToken, waNumber, waLink, confirmMessage,
  DEFAULT_SETTINGS,
} from '../src/data/lastmile.js'

describe('customer confirmations', () => {
  it('turns windows into minutes after the shift start', () => {
    expect(windowRange('morning')).toEqual([0, 240])
    expect(windowRange('evening')).toEqual([480, 720])
    expect(windowRange('any')).toBeNull()
    expect(windowRange('afternoon', '09:00')).toEqual([180, 420])
    expect(windowsFor(DEFAULT_SETTINGS)).toEqual(['morning', 'afternoon'])
    expect(windowsFor({ ...DEFAULT_SETTINGS, shiftMinutes: 600 })).toEqual(['morning', 'afternoon', 'evening'])
    expect(withWindow({ id: 'a', timeWindow: 'afternoon' })).toMatchObject({ notBefore: 240, latest: 480 })
    expect(withWindow({ id: 'a', timeWindow: 'any' })).toEqual({ id: 'a', timeWindow: 'any' })
  })

  it('orders stops by window, morning first', () => {
    const groups = [
      { stops: [{ id: 'a1', timeWindow: 'afternoon' }, { id: 'a2', timeWindow: 'morning' }] },
      { stops: [{ id: 'b1' }, { id: 'b2', timeWindow: 'morning' }] },
    ]
    expect(sequence(groups).map((s) => s.id)).toEqual(['a2', 'b1', 'b2', 'a1'])
    expect(sequence([{ stops: [{ id: 'x' }, { id: 'y' }] }]).map((s) => s.id)).toEqual(['x', 'y'])
  })

  it('keeps confirmed stops when a day is too full', () => {
    const d = STANDARD_DISTRICTS.find((x) => x.city === 'Riyadh')
    const deliveries = Array.from({ length: 120 }, (_, i) => ({ id: `S${i}`, districtId: d.id, confirmStatus: i >= 100 ? 'confirmed' : null }))
    const plan = planDay({ city: 'Riyadh', districts: STANDARD_DISTRICTS, deliveries, drivers: ['d1'] })
    const planned = new Set(plan.routes.flatMap((r) => r.stops.map((s) => s.id)))
    expect(plan.unplanned.length).toBeGreaterThan(0)
    for (let i = 100; i < 120; i++) expect(planned.has(`S${i}`)).toBe(true)
  })

  it('builds WhatsApp links', () => {
    expect(waNumber('0551234567')).toBe('966551234567')
    expect(waNumber('551234567')).toBe('966551234567')
    expect(waNumber('+966 55 123 4567')).toBe('966551234567')
    expect(waNumber('00966551234567')).toBe('966551234567')
    expect(waNumber('12345')).toBeNull()
    const text = confirmMessage({ recipient: 'سارة', company: 'LOGIX', store: 'متجر', reference: 'SHP-1', day: 'غداً', link: 'https://x/c/t' })
    expect(text).toContain('SHP-1')
    expect(text).toContain('https://x/c/t')
    expect(waLink('0551234567', 'مرحبا')).toBe(`https://wa.me/966551234567?text=${encodeURIComponent('مرحبا')}`)
    expect(waLink('', 'x')).toBeNull()
  })

  it('makes long unguessable tokens', () => {
    const a = newToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{24}$/)
    expect(newToken()).not.toBe(a)
  })
})
