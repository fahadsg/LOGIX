import ar from './ar.js'

// Plain module (no React) so data helpers and Node scripts can use it.
export const LOCALES = { en: 'en-GB', ar: 'ar-u-ca-gregory-nu-latn' } // Gregorian calendar, Latin digits
let current = 'en'
export const setLang = (l) => { current = l }
export const currentLang = () => current
export const currentLocale = () => LOCALES[current]

// English text is the key; Arabic comes from ar.js (falls back to English if missing).
// translate('Hello {name}', { name }) interpolates {placeholders}.
// Display text for code-like keys in English.
const en = {
  'action:INSERT': 'created', 'action:UPDATE': 'updated', 'action:DELETE': 'deleted',
  'entity:all': 'All types', 'entity:shipment': 'shipment', 'entity:vehicle': 'vehicle', 'entity:customer': 'customer',
  'entity:invoice': 'invoice', 'entity:rate': 'rate', 'entity:member': 'a member', 'entity:invitation': 'an invitation', 'entity:company': 'company details', 'entity:driver': 'driver', 'entity:warehouse': 'warehouse', 'entity:product': 'product', 'entity:location': 'storage location', 'entity:stock': 'stock', 'entity:receipt': 'receipt', 'entity:order': 'order', 'entity:count': 'stock count',
  'receipt:Expected': 'Expected', 'receipt:Receiving': 'Receiving', 'receipt:Completed': 'Completed', 'receipt:Cancelled': 'Cancelled',
  'currency:SAR': 'Saudi riyal (SAR)', 'currency:USD': 'US dollar (USD)',
  'service:storage': 'Storage', 'service:inbound': 'Inbound handling', 'service:outbound': 'Outbound handling',
  'movement:receipt': 'Receipt', 'movement:shipment': 'Shipment', 'movement:move': 'Move', 'movement:adjust': 'Adjustment', 'movement:count': 'Count',
  'count:Open': 'Open', 'count:Completed': 'Completed', 'count:Cancelled': 'Cancelled',
  'ease:easy': 'Easy', 'ease:normal': 'Medium', 'ease:hard': 'Hard', 'access:easy': 'Easy to reach', 'access:normal': 'Normal', 'access:hard': 'Hard to reach', 'dir:N': 'north', 'dir:NE': 'north-east', 'dir:E': 'east', 'dir:SE': 'south-east', 'dir:S': 'south', 'dir:SW': 'south-west', 'dir:W': 'west', 'dir:NW': 'north-west', 'delivery:Pending': 'To plan', 'delivery:Assigned': 'On route', 'delivery:NoAnswer': 'No answer, coming back', 'delivery:Delivered': 'Delivered', 'delivery:Cancelled': 'Cancelled', 'delivery:Rescheduled': 'Moved to next day', 'attempt:delivered': 'Delivered', 'attempt:no_answer': 'No answer', 'wa:sent': '✓ Sent', 'wa:delivered': '✓✓ Delivered', 'wa:read': '✓✓ Read', 'wa:failed': 'Not delivered', 'window:morning': 'Morning (8–12)', 'window:afternoon': 'Afternoon (12–4)', 'window:evening': 'Evening (4–8)', 'window:any': 'Any time', 'confirm:none': 'Not sent', 'confirm:sent': 'Waiting for an answer', 'confirm:confirmed': 'Confirmed', 'confirm:postponed': 'Moved to another day',
  'order:Open': 'Open', 'order:Picking': 'Picking', 'order:Shipped': 'Shipped', 'order:Cancelled': 'Cancelled',
}

export function translate(key, vars, lang = current) {
  let s = (lang === 'ar' ? ar[key] : en[key]) || key
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m))
  return s
}
