import { useT } from '../i18n/index.jsx'

// "Riyadh → Jeddah", with translated city names and the arrow flipped in RTL.
export default function Lane({ from, to }) {
  const { t, dir } = useT()
  return <>{t(from)} {dir === 'rtl' ? '←' : '→'} {t(to)}</>
}
