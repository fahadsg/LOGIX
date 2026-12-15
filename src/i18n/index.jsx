import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { setLang as setModuleLang, translate, LOCALES, currentLocale } from './locale.js'

// eslint-disable-next-line react-refresh/only-export-components
export { translate, LOCALES, currentLocale }
const KEY = 'logix:lang'
const Ctx = createContext(null)

export function LangProvider({ children }) {
  const [lang, setLang] = useState(() => {
    const saved = localStorage.getItem(KEY)
    if (saved === 'ar' || saved === 'en') return saved
    return 'ar' // Arabic by default for everyone; the toggle switches to English and is remembered
  })
  setModuleLang(lang)

  useEffect(() => {
    localStorage.setItem(KEY, lang)
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])

  const value = useMemo(() => ({
    lang,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    setLang,
    t: (k, v) => translate(k, v, lang),
  }), [lang])

  // key={lang} remounts the tree so every formatted date/number picks up the new locale
  return <Ctx.Provider value={value}><div key={lang} className="contents">{children}</div></Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useT = () => useContext(Ctx)
