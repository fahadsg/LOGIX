import { describe, it, expect } from 'vitest'
import {
  validVat, invoiceTypeFor, tlvBase64, decodeTlv, qrPayload, invoiceLines, invoiceXml, buildCreditNote,
  activeInvoices, signedTotal, sellerGaps, uuidFrom, partyOf,
} from '../src/data/zatca.js'
import { buildInvoice, seedOrganization, seedCustomers, seedInvoices, fmtMoney } from '../src/data/mock.js'
import { unbilledServices } from '../src/data/billing.js'

describe('ZATCA e-invoicing', () => {
  it('checks Saudi VAT numbers', () => {
    expect(validVat('310123456700003')).toBe(true)
    expect(validVat('210123456700003')).toBe(false)
    expect(validVat('31012345670000')).toBe(false)
    expect(validVat('')).toBe(false)
    expect(invoiceTypeFor({ vatNumber: '300456789100003' })).toBe('standard')
    expect(invoiceTypeFor({ vatNumber: '' })).toBe('simplified')
  })

  it('encodes the QR code as in the ZATCA example', () => {
    const b64 = tlvBase64(['Bobs Records', '310122393500003', '2022-04-25T15:30:00Z', '1000.00', '150.00'])
    expect(b64).toBe('AQxCb2JzIFJlY29yZHMCDzMxMDEyMjM5MzUwMDAwMwMUMjAyMi0wNC0yNVQxNTozMDowMFoEBzEwMDAuMDAFBjE1MC4wMA==')
    // Arabic names are counted in UTF-8 bytes
    const ar = decodeTlv(tlvBase64(['شيب لاين', '310123456700003']))
    expect(ar[1]).toBe('شيب لاين')
  })

  it('puts seller, VAT number, time and totals in the invoice QR code', () => {
    const inv = seedInvoices[0]
    const f = decodeTlv(qrPayload(inv, inv.seller))
    expect(f[1]).toBe('Shipline Logistics Co.')
    expect(f[2]).toBe('310123456700003')
    expect(f[3]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
    expect(f[4]).toBe(inv.total.toFixed(2))
    expect(f[5]).toBe(inv.vat.toFixed(2))
  })

  it('freezes seller and buyer on new invoices', () => {
    const c = seedCustomers[0]
    const inv = buildInvoice({ id: 'INV-T1', customer: c, shipments: [], rates: [], issuedAt: '2026-12-15T10:00:00Z', seller: seedOrganization, icv: 9,
      services: { lines: [{ code: 'storage', quantity: 10, rate: 2, amount: 20, from: '2026-12-01', to: '2026-12-10' }], periodFrom: '2026-12-01', periodTo: '2026-12-10' } })
    expect(inv).toMatchObject({ kind: 'invoice', invoiceType: 'standard', currency: 'SAR', icv: 9, subtotal: 20, vat: 3, total: 23 })
    expect(inv.seller).toEqual(partyOf(seedOrganization))
    expect(inv.buyer.vatNumber).toBe(c.vatNumber)
    expect(inv.uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(uuidFrom('INV-T1')).toBe(inv.uuid)
  })

  it('lists lines with VAT and writes UBL XML', () => {
    const inv = { ...seedInvoices[0], serviceLines: [{ code: 'inbound', quantity: 3, rate: 5, amount: 15, refs: ['RCV-001'] }] }
    const lines = invoiceLines(inv, [])
    expect(lines.at(-1)).toMatchObject({ kind: 'service', quantity: 3, price: 5, net: 15, vat: 2.25, gross: 17.25 })
    const xml = invoiceXml(inv, { seller: inv.seller, buyer: inv.buyer, lines, names: lines.map((l) => l.ref) })
    expect(xml).toContain('<cbc:InvoiceTypeCode name="0100000">388</cbc:InvoiceTypeCode>')
    expect(xml).toContain(`<cbc:UUID>${inv.uuid}</cbc:UUID>`)
    expect(xml).toContain('<cbc:CompanyID>310123456700003</cbc:CompanyID>')
    expect(xml).toContain('<cbc:BuildingNumber>7421</cbc:BuildingNumber>')
    expect(xml.match(/<cac:InvoiceLine>/g)).toHaveLength(lines.length)
    expect(xml).not.toContain('BillingReference')

    const note = buildCreditNote(inv, { id: 'CN-00001', icv: 99, uuid: uuidFrom('CN'), issuedAt: '2026-12-15T10:00:00Z', reason: 'Wrong <rate> & terms' })
    const cx = invoiceXml(note, { seller: note.seller, buyer: note.buyer, lines })
    expect(cx).toContain('>381</cbc:InvoiceTypeCode>')
    expect(cx).toContain(`<cbc:ID>${inv.id}</cbc:ID></cac:InvoiceDocumentReference>`)
    expect(cx).toContain('Wrong &lt;rate&gt; &amp; terms')
  })

  it('makes credited work billable again', () => {
    const c = seedCustomers[2]
    const d = {
      invoices: [], products: [], receipts: [], receiptLines: [], orders: [], orderLines: [], picks: [],
      serviceRates: [{ code: 'storage', rate: 1 }],
      storageDays: [{ customerId: c.id, day: '2026-12-01', pallets: 4 }, { customerId: c.id, day: '2026-12-02', pallets: 4 }],
    }
    const services = unbilledServices(d, c.id, '2026-12-02')
    expect(services.amount).toBe(8)
    const inv = buildInvoice({ id: 'INV-T2', customer: c, shipments: [], rates: [], issuedAt: '2026-12-03T08:00:00Z', seller: seedOrganization, services })
    d.invoices = [inv]
    expect(unbilledServices(d, c.id, '2026-12-02').lines).toHaveLength(0)
    const note = buildCreditNote(inv, { id: 'CN-1', icv: 2, uuid: 'x', issuedAt: '2026-12-03T09:00:00Z', reason: 'Wrong rate' })
    d.invoices = [{ ...inv, status: 'Credited' }, note]
    expect(activeInvoices(d.invoices)).toHaveLength(0)
    expect(unbilledServices(d, c.id, '2026-12-02').amount).toBe(8)
    expect(signedTotal(note)).toBe(-inv.total)
  })

  it('reports missing company details and formats money in the invoice currency', () => {
    expect(sellerGaps(seedOrganization)).toEqual([])
    expect(sellerGaps({ name: 'X', vatNumber: '123' })).toEqual(['VAT number', 'Address', 'Building number', 'City', 'Postal code'])
    expect(fmtMoney(1234.5, 'SAR').replace(/\s/g, ' ')).toBe('SAR 1,234.50')
    expect(fmtMoney(12, 'USD')).toBe('$12.00')
  })
})

import { needsUpgrade } from '../src/data/backend.js'
describe('database errors', () => {
  it('recognises a database that needs its update files', () => {
    expect(needsUpgrade("Could not find the table 'public.picks' in the schema cache")).toBe(true)
    expect(needsUpgrade('column invoices.icv does not exist')).toBe(true)
    expect(needsUpgrade("Could not find the function public.credit_invoice(p_icv) in the schema cache")).toBe(true)
    expect(needsUpgrade('Only admins can issue credit notes')).toBe(false)
  })
})
