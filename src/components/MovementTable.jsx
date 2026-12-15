import { Link } from 'react-router-dom'
import { fmtDateTime } from '../data/mock.js'
import { useT } from '../i18n/index.jsx'

const REF_LINK = { RCV: '/receiving/', ORD: '/orders/', CNT: '/counts/' }
const refLink = (ref) => REF_LINK[String(ref).split('-')[0]] && `${REF_LINK[String(ref).split('-')[0]]}${ref}`

// Stock movements, newest first. products: pass to show a product column.
export default function MovementTable({ title, rows, locations, products }) {
  const { t } = useT()
  const code = (id) => locations?.find((l) => l.id === id)?.code || id
  return (
    <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      {title && <h2 className="px-5 pt-4 text-sm font-semibold text-ink">{title}</h2>}
      <table aria-label={title || t("Movements")} className="mt-2 w-full min-w-[720px] text-start text-sm">
        <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            {[t('When'), ...(products ? [t('Product')] : []), t('Location'), t('Lot'), t('Change'), t('Reason'), t('Reference')].map((h, i) => (
              <th key={i} className={`px-4 py-2 font-medium ${h === t('Change') ? 'text-end' : ''}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((m) => {
            const p = products?.find((x) => x.id === m.productId)
            const link = m.ref && refLink(m.ref)
            return (
              <tr key={m.id}>
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{fmtDateTime(m.at)}</td>
                {products && <td className="px-4 py-2.5"><Link to={`/inventory/products/${m.productId}`} className="font-medium text-brand-700 hover:underline"><bdi>{p?.sku || m.productId}</bdi></Link></td>}
                <td className="px-4 py-2.5 font-medium text-ink"><bdi>{code(m.locationId)}</bdi></td>
                <td className="px-4 py-2.5 text-slate-600">{m.lot ? <bdi>{m.lot}</bdi> : '—'}</td>
                <td className={`tabular px-4 py-2.5 text-end font-medium ${m.delta > 0 ? 'text-emerald-700' : 'text-rose-700'}`} dir="ltr">{m.delta > 0 ? '+' : ''}{m.delta.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-slate-600">{t(`movement:${m.reason}`)}</td>
                <td className="px-4 py-2.5">{link ? <Link to={link} className="text-brand-700 hover:underline">{m.ref}</Link> : <span className="text-slate-400">{m.ref || '—'}</span>}</td>
              </tr>
            )
          })}
          {!rows.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">{t("No movements.")}</td></tr>}
        </tbody>
      </table>
    </section>
  )
}
