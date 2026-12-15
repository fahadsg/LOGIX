import { useEffect } from 'react'
import { X } from 'lucide-react'
import { useT } from '../i18n/index.jsx'

export default function Modal({ title, onClose, children }) {
  const { t } = useT()
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <button onClick={onClose} className="p-1 text-slate-500 hover:text-ink" aria-label={t("Close")}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
