// Small icon button for table rows. disabledReason: why it can't be used now (shown as a tooltip).
export default function IconButton({ label, onClick, disabledReason, danger, children }) {
  return (
    <button onClick={disabledReason ? undefined : onClick} disabled={!!disabledReason} title={disabledReason || label} aria-label={label}
      className={`rounded p-1 text-slate-400 disabled:opacity-30 ${danger ? 'hover:bg-rose-50 hover:text-rose-600' : 'hover:bg-slate-100 hover:text-ink'} disabled:hover:bg-transparent disabled:hover:text-slate-400`}>
      {children}
    </button>
  )
}
