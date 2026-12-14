import ar from './ar.js'

// Plain module (no React) so data helpers and Node scripts can use it.
export const LOCALES = { en: 'en-GB', ar: 'ar-u-ca-gregory-nu-latn' } // Gregorian calendar, Latin digits
let current = 'en'
export const setLang = (l) => { current = l }
export const currentLang = () => current
export const currentLocale = () => LOCALES[current]

// English text is the key; Arabic comes from ar.js (falls back to English if missing).
// translate('Hello {name}', { name }) interpolates {placeholders}.
export function translate(key, vars, lang = current) {
  let s = (lang === 'ar' && ar[key]) || key
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m))
  return s
}
