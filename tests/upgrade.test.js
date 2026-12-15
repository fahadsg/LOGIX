import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { upgradeSql } from '../scripts/gen-upgrade.mjs'

describe('supabase/upgrade.sql', () => {
  it('matches the migrations (run npm run upgrade:sql after changing one)', () => {
    expect(readFileSync(new URL('../supabase/upgrade.sql', import.meta.url), 'utf8')).toBe(upgradeSql())
  })
})
