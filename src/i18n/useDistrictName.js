import { useT } from './index.jsx'

// District name in the current language.
export const useDistrictName = () => {
  const { lang } = useT()
  return (d) => (d ? (lang === 'ar' ? d.nameAr || d.name : d.name) : '—')
}
