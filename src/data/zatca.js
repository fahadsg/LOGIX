// ZATCA (Saudi e-invoicing, "Fatoora") helpers: VAT number check, the QR code payload (TLV, base64),
// invoice lines with VAT, and the UBL 2.1 XML of an invoice or credit note.
// Phase 1 (generation) is covered in full. Phase 2 (integration) also needs the XML signed with a
// ZATCA-issued certificate (CSID) and sent to the Fatoora API; that has to run on a server.

export const VAT_RATE = 0.15

export const SAR_PER_USD = 3.75 // fixed peg; used for the VAT total in SAR when invoicing in USD
export const CURRENCIES = ['SAR', 'USD']

const money = (n) => Math.round(n * 100) / 100

// Saudi VAT registration number: 15 digits, first and last digit 3.
export const validVat = (v) => /^3\d{13}3$/.test(String(v || '').trim())

// Standard (B2B) tax invoice when the buyer has a VAT number, simplified (B2C) otherwise.
export const invoiceTypeFor = (customer) => (validVat(customer?.vatNumber) ? 'standard' : 'simplified')

// Which details ZATCA needs that the seller (company profile) is missing.
export function sellerGaps(org) {
  const gaps = []
  if (!(org.legalName || org.name)) gaps.push('Legal name')
  if (!validVat(org.vatNumber)) gaps.push('VAT number')
  if (!org.address) gaps.push('Address')
  if (!org.buildingNumber) gaps.push('Building number')
  if (!org.city) gaps.push('City')
  if (!org.postalCode) gaps.push('Postal code')
  return gaps
}

// Seller / buyer details frozen on the invoice when it is issued.
export const partyOf = (x) => x && ({
  name: x.legalName || x.name || '',
  vatNumber: x.vatNumber || '',
  crNumber: x.crNumber || '',
  address: x.address || '',
  buildingNumber: x.buildingNumber || '',
  district: x.district || '',
  city: x.city || '',
  postalCode: x.postalCode || '',
  country: x.country || 'Saudi Arabia',
})

// ── QR code: tag-length-value fields, UTF-8, base64 (tags 1-5 of the ZATCA spec).
export function tlvBase64(values) {
  const enc = new TextEncoder()
  const parts = []
  values.forEach((v, i) => {
    const bytes = enc.encode(String(v))
    if (bytes.length > 255) throw new Error(`QR field ${i + 1} is too long`)
    parts.push(i + 1, bytes.length, ...bytes)
  })
  let s = ''
  for (const b of parts) s += String.fromCharCode(b)
  return btoa(s)
}

export function decodeTlv(b64) {
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  const out = {}
  for (let i = 0; i < bytes.length;) {
    const tag = bytes[i]
    const len = bytes[i + 1]
    out[tag] = new TextDecoder().decode(bytes.slice(i + 2, i + 2 + len))
    i += 2 + len
  }
  return out
}

// ISO 8601 without milliseconds, e.g. 2026-12-15T09:30:00Z
export const zatcaTime = (iso) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, 'Z')

export function qrPayload(inv, seller) {
  return tlvBase64([seller.name, seller.vatNumber, zatcaTime(inv.issuedAt), inv.total.toFixed(2), inv.vat.toFixed(2)])
}

// ── Lines: every shipment and warehouse service as one line, with its VAT.
export function invoiceLines(inv, shipments = []) {
  const byId = new Map(shipments.map((s) => [s.id, s]))
  const lines = (inv.shipmentIds || []).map((id) => {
    const s = byId.get(id)
    return { kind: 'shipment', ref: id, shipment: s, quantity: 1, unit: 'shipment', price: inv.lineAmounts?.[id] ?? 0, net: inv.lineAmounts?.[id] ?? 0 }
  })
  for (const l of inv.serviceLines || []) lines.push({ kind: 'service', ref: l.code, service: l, quantity: l.quantity, unit: 'pallet', price: l.rate, net: l.amount })
  return lines.map((l) => ({ ...l, vat: money(l.net * VAT_RATE), gross: money(l.net + money(l.net * VAT_RATE)) }))
}

// ── UBL 2.1 XML (ZATCA profile). Unsigned: the stamp is added by the integration step.
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const amt = (n) => Number(n).toFixed(2)
const COUNTRY_CODE = { 'Saudi Arabia': 'SA', 'United Arab Emirates': 'AE', Qatar: 'QA', Kuwait: 'KW', Bahrain: 'BH', Oman: 'OM' }

function partyXml(p, tag) {
  if (!p) return ''
  return `  <cac:${tag}>
    <cac:Party>${p.crNumber ? `
      <cac:PartyIdentification><cbc:ID schemeID="CRN">${esc(p.crNumber)}</cbc:ID></cac:PartyIdentification>` : ''}
      <cac:PostalAddress>
        <cbc:StreetName>${esc(p.address)}</cbc:StreetName>
        <cbc:BuildingNumber>${esc(p.buildingNumber)}</cbc:BuildingNumber>
        <cbc:CitySubdivisionName>${esc(p.district)}</cbc:CitySubdivisionName>
        <cbc:CityName>${esc(p.city)}</cbc:CityName>
        <cbc:PostalZone>${esc(p.postalCode)}</cbc:PostalZone>
        <cac:Country><cbc:IdentificationCode>${COUNTRY_CODE[p.country] || 'SA'}</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>${p.vatNumber ? `
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${esc(p.vatNumber)}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>` : ''}
      <cac:PartyLegalEntity><cbc:RegistrationName>${esc(p.name)}</cbc:RegistrationName></cac:PartyLegalEntity>
    </cac:Party>
  </cac:${tag}>`
}

// names: line description per line (shipment route or service name), in the language wanted.
export function invoiceXml(inv, { seller, buyer, lines, names = [] }) {
  const cur = inv.currency || 'SAR'
  const credit = inv.kind === 'credit'
  const typeName = inv.invoiceType === 'standard' ? '0100000' : '0200000'
  const issued = new Date(inv.issuedAt).toISOString()
  const vatSar = cur === 'SAR' ? inv.vat : money(inv.vat * SAR_PER_USD)
  const rate = amt(VAT_RATE * 100)
  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ProfileID>reporting:1.0</cbc:ProfileID>
  <cbc:ID>${esc(inv.id)}</cbc:ID>
  <cbc:UUID>${esc(inv.uuid)}</cbc:UUID>
  <cbc:IssueDate>${issued.slice(0, 10)}</cbc:IssueDate>
  <cbc:IssueTime>${issued.slice(11, 19)}</cbc:IssueTime>
  <cbc:InvoiceTypeCode name="${typeName}">${credit ? 381 : 388}</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>
  <cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>${credit ? `
  <cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${esc(inv.originalId)}</cbc:ID></cac:InvoiceDocumentReference></cac:BillingReference>` : ''}
  <cac:AdditionalDocumentReference><cbc:ID>ICV</cbc:ID><cbc:UUID>${inv.icv ?? ''}</cbc:UUID></cac:AdditionalDocumentReference>
  <cac:AdditionalDocumentReference>
    <cbc:ID>QR</cbc:ID>
    <cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${qrPayload(inv, seller)}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment>
  </cac:AdditionalDocumentReference>
${partyXml(seller, 'AccountingSupplierParty')}
${partyXml(buyer, 'AccountingCustomerParty')}
  <cac:Delivery><cbc:ActualDeliveryDate>${esc(inv.periodTo || issued.slice(0, 10))}</cbc:ActualDeliveryDate></cac:Delivery>
  <cac:PaymentMeans>
    <cbc:PaymentMeansCode>30</cbc:PaymentMeansCode>${credit ? `
    <cbc:InstructionNote>${esc(inv.reason)}</cbc:InstructionNote>` : ''}
  </cac:PaymentMeans>
  <cac:TaxTotal><cbc:TaxAmount currencyID="SAR">${amt(vatSar)}</cbc:TaxAmount></cac:TaxTotal>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${cur}">${amt(inv.vat)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${cur}">${amt(inv.subtotal)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${cur}">${amt(inv.vat)}</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${cur}">${amt(inv.subtotal)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${cur}">${amt(inv.subtotal)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${cur}">${amt(inv.total)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="${cur}">${amt(inv.total)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${lines.map((l, i) => `  <cac:InvoiceLine>
    <cbc:ID>${i + 1}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="PCE">${l.quantity}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${cur}">${amt(l.net)}</cbc:LineExtensionAmount>
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${cur}">${amt(l.vat)}</cbc:TaxAmount>
      <cbc:RoundingAmount currencyID="${cur}">${amt(l.gross)}</cbc:RoundingAmount>
    </cac:TaxTotal>
    <cac:Item>
      <cbc:Name>${esc(names[i] || l.ref)}</cbc:Name>
      <cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="${cur}">${amt(l.price)}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>`).join('\n')}
</Invoice>
`
}

// Invoices that count as billed: credit notes and the invoices they cancel do not.
export const activeInvoices = (invoices) => (invoices || []).filter((i) => i.kind !== 'credit' && i.status !== 'Credited')

// Signed amount for totals: credit notes subtract.
export const signedTotal = (i) => (i.kind === 'credit' ? -i.total : i.total)

// Deterministic UUID (v4 layout) from a string, for seed data.
export function uuidFrom(str) {
  let h = 0x811c9dc5
  let hex = ''
  for (let round = 0; hex.length < 32; round++) {
    for (const c of `${str}:${round}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
    hex += h.toString(16).padStart(8, '0')
  }
  hex = hex.slice(0, 32).split('')
  hex[12] = '4'
  hex[16] = '89ab'[parseInt(hex[16], 16) % 4]
  const s = hex.join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`
}

export const newUuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : uuidFrom(`${Date.now()}-${Math.random()}`))

// A full credit note for an invoice (ZATCA: corrections are made with a credit note, never by editing).
export function buildCreditNote(inv, { id, icv, uuid, issuedAt, reason }) {
  return {
    ...inv,
    id, icv, uuid, issuedAt,
    dueAt: issuedAt,
    kind: 'credit',
    originalId: inv.id,
    reason,
    status: 'Issued',
    paidAt: null,
  }
}
