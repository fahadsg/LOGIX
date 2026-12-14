import { Languages } from 'lucide-react'
import { useT } from '../i18n/index.jsx'

export default function LangToggle({ className = '' }) {
  const { lang, setLang } = useT()
  const next = lang === 'ar' ? 'en' : 'ar'
  return (
    <button onClick={() => setLang(next)} lang={next}
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 ${className}`}>
      <Languages size={16} /> {next === 'ar' ? 'العربية' : 'English'}
    </button>
  )
}
