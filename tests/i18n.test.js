import { describe, expect, it } from 'vitest'
import { collectKeys } from '../scripts/i18n-keys.mjs'
import ar from '../src/i18n/ar.js'
import { translate } from '../src/i18n/locale.js'

// Values passed through t() that are codes, not text.
const NOT_TEXT = new Set(['signup'])
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('translations', () => {
  const keys = collectKeys().filter((k) => !NOT_TEXT.has(k))

  it('finds the keys used in the code', () => {
    expect(keys.length).toBeGreaterThan(150)
  })

  it('has Arabic for every key used in the code', () => {
    expect(keys.filter((k) => !(k in ar))).toEqual([])
  })

  it('keeps the same {placeholders} in Arabic', () => {
    const bad = Object.entries(ar).filter(([k, v]) => placeholders(k).join() !== placeholders(v).join())
    expect(bad).toEqual([])
  })

  it('interpolates and falls back to English', () => {
    expect(translate('{n} of {total} shipments', { n: 3, total: 9 }, 'ar')).toBe('3 من 9 شحنة')
    expect(translate('Not a real key', null, 'ar')).toBe('Not a real key')
    expect(translate('action:UPDATE', null, 'en')).toBe('updated')
  })
})
