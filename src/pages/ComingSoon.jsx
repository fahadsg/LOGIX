export default function ComingSoon({ title, phase }) {
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="text-xl font-semibold text-ink">{title}</h1>
      <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-white p-12 text-center">
        <p className="text-sm text-slate-600">This module is planned for <strong>Phase {phase}</strong>.</p>
        <p className="mt-1 text-xs text-slate-500">See ROADMAP.md in the repository.</p>
      </div>
    </div>
  )
}
