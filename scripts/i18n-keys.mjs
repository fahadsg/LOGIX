// Lists every literal key passed to t()/translate() in src/. Used by the i18n test.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f)
  return statSync(p).isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(f) ? [p] : []
})

export function collectKeys(root = new URL('../src', import.meta.url).pathname) {
  const keys = new Set()
  for (const f of walk(root)) {
    const s = readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '') // ignore comments
    for (const m of s.matchAll(/\b(?:t|translate)\(\s*(['"])((?:(?!\1)[^\\]|\\.)*)\1/g)) keys.add(m[2].replace(/\\(.)/g, '$1'))
    // t(cond ? 'a' : 'b') and t(x === 1 ? 'a' : 'b')
    for (const m of s.matchAll(/\bt\(([^()]*?\?\s*'[^']*'\s*:\s*'[^']*'(?:\s*:\s*'[^']*')*)/g))
      for (const q of m[1].matchAll(/'([^']*)'/g)) if (/[A-Za-z]{2}/.test(q[1]) && !/^(Paid|Pending|customer|Maintenance)$/.test(q[1]) || /\s/.test(q[1])) keys.add(q[1])
  }
  return [...keys].sort()
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(collectKeys().join('\n'))
