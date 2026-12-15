import { useEffect, useRef, useState } from 'react'
import { ScanLine } from 'lucide-react'
import Modal from './Modal.jsx'
import { useT } from '../i18n/index.jsx'

// Reads barcodes with the device camera (HTTPS, permission asked by the browser). Codes can also be
// typed, or sent by a USB/Bluetooth scanner that types like a keyboard. onCode(code) returns a short
// result message (or { error }) shown under the camera; the dialog stays open for the next scan.
function ScanDialog({ title, onCode, onClose }) {
  const { t } = useT()
  const video = useRef(null)
  const last = useRef({ code: null, at: 0 })
  const [camera, setCamera] = useState(() => (navigator.mediaDevices?.getUserMedia ? 'starting' : 'off')) // starting | on | off
  const [result, setResult] = useState(null)
  const [typed, setTyped] = useState('')

  const handle = (raw) => {
    const code = String(raw || '').trim()
    if (!code) return
    const now = Date.now()
    if (code === last.current.code && now - last.current.at < 1500) return // same label still in view
    last.current = { code, at: now }
    const r = onCode(code)
    setResult(typeof r === 'string' ? { text: r } : r?.error ? { text: r.error, error: true } : { text: code })
    if (navigator.vibrate) navigator.vibrate(60)
  }
  const handleRef = useRef(handle)
  useEffect(() => { handleRef.current = handle })

  useEffect(() => {
    let controls = null
    let stopped = false
    if (!navigator.mediaDevices?.getUserMedia) return undefined
    import('@zxing/browser').then(({ BrowserMultiFormatReader }) => {
      if (stopped) return
      return new BrowserMultiFormatReader().decodeFromConstraints({ video: { facingMode: 'environment' } }, video.current, (res) => {
        if (res) handleRef.current(res.getText())
      }).then((c) => { controls = c; if (stopped) c.stop(); else setCamera('on') })
    }).catch(() => !stopped && setCamera('off'))
    return () => { stopped = true; controls?.stop() }
  }, [])

  return (
    <Modal title={title || t('Scan barcode')} onClose={onClose}>
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-md bg-slate-900" style={{ aspectRatio: '4 / 3', display: camera === 'off' ? 'none' : undefined }}>
          <video ref={video} className="h-full w-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-rose-500/80" />
          {camera === 'starting' && <p className="absolute inset-0 grid place-items-center text-sm text-white">{t("Starting camera…")}</p>}
        </div>
        {camera === 'off' && <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">{t("The camera isn't available here. Type the code, or use a barcode scanner.")}</p>}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); last.current = { code: null, at: 0 }; handle(typed); setTyped('') }}>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus={camera === 'off'} dir="ltr" aria-label={t("Barcode or code")}
            placeholder={t("Barcode or code")} className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" />
          <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">{t("Enter")}</button>
        </form>
        {result && <p role="status" className={`text-sm font-medium ${result.error ? 'text-rose-700' : 'text-emerald-700'}`}>{result.text}</p>}
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("Done")}</button>
        </div>
      </div>
    </Modal>
  )
}

export default function ScanButton({ onCode, title, label, className = '' }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 ${className}`}>
        <ScanLine size={14} /> {label || t('Scan')}
      </button>
      {open && <ScanDialog title={title} onCode={onCode} onClose={() => setOpen(false)} />}
    </>
  )
}
