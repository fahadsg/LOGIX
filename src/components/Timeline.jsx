import { fmtDateTime } from '../data/mock.js'

export default function Timeline({ events, delayed }) {
  const lastDone = events.findLastIndex((e) => e.done)
  return (
    <ol className="relative space-y-6">
      {events.map((e, i) => {
        const current = i === lastDone
        return (
          <li key={e.label} className="relative flex gap-4">
            {i < events.length - 1 && (
              <span className={`absolute left-[7px] top-5 h-[calc(100%+0.5rem)] w-0.5 ${e.done && events[i + 1].done ? 'bg-brand-500' : 'bg-slate-200'}`} />
            )}
            <span
              className={`relative mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${
                current && delayed ? 'border-rose-500 bg-rose-500' : e.done ? 'border-brand-500 bg-brand-500' : 'border-slate-300 bg-white'
              }`}
            />
            <div>
              <div className={`text-sm font-medium ${e.done ? 'text-ink' : 'text-slate-400'}`}>
                {e.label}{current && delayed && <span className="ml-2 text-rose-600">· Delayed</span>}
              </div>
              <div className="text-xs text-slate-500">{e.location} · {fmtDateTime(e.at)}</div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
