import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { useData } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { useT } from '../i18n/index.jsx'
import { buildNotifications } from '../data/notifications.js'

const KEY = 'logix:notif-read'
const dot = { bad: 'bg-rose-500', warn: 'bg-amber-500', info: 'bg-sky-500' }

export default function NotificationBell() {
  const { t } = useT()
  const data = useData()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [read, setRead] = useState(() => new Set(JSON.parse(localStorage.getItem(`${KEY}:${user.id}`) || '[]')))
  const items = useMemo(() => buildNotifications(data, user), [data, user])
  const unread = items.filter((n) => !read.has(n.key)).length

  const markAll = () => {
    const next = new Set(items.map((n) => n.key)) // drop keys that no longer apply
    localStorage.setItem(`${KEY}:${user.id}`, JSON.stringify([...next]))
    setRead(next)
  }

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="relative rounded-md p-2 text-slate-500 hover:bg-slate-100" aria-label={t('Notifications')} aria-expanded={open}>
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute -end-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white tabular">{unread > 9 ? '9+' : unread}</span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute end-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-md border border-slate-200 bg-white shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
              <span className="text-sm font-semibold text-ink">{t('Notifications')}</span>
              {unread > 0 && <button onClick={markAll} className="text-xs text-brand-700 hover:underline">{t('Mark all as read')}</button>}
            </div>
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {items.map((n) => (
                <li key={n.key}>
                  <Link to={n.to} onClick={() => setOpen(false)} className={`flex items-start gap-3 px-4 py-2.5 text-sm hover:bg-slate-50 ${read.has(n.key) ? 'text-slate-500' : 'text-ink'}`}>
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${read.has(n.key) ? 'bg-slate-300' : dot[n.tone]}`} />
                    <span>{t(...n.text)}</span>
                  </Link>
                </li>
              ))}
              {!items.length && <li className="px-4 py-8 text-center text-sm text-slate-500">{t("You're all caught up.")}</li>}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}
