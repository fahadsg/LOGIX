// Database access for the WhatsApp Edge Functions. Uses the service role key that Supabase gives every
// Edge Function (SUPABASE_SERVICE_ROLE_KEY); it never leaves the server.
import { createClient } from 'npm:@supabase/supabase-js@2'

const OPEN = ['Pending', 'Assigned', 'NoAnswer']

export function makeDb() {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const check = <T>({ data, error }: { data: T; error: { message: string } | null }) => { if (error) throw new Error(error.message); return data }
  const org = (o: Record<string, unknown>) => ({
    id: o.id, name: o.name, legalName: o.legal_name, whatsappAuto: o.whatsapp_auto, whatsappSendTime: o.whatsapp_send_time,
    whatsappReminderHours: o.whatsapp_reminder_hours, whatsappTemplate: o.whatsapp_template, whatsappLanguage: o.whatsapp_language,
  })
  const delivery = (d: Record<string, unknown>) => ({
    id: d.id, shipmentId: d.shipment_id, reference: d.reference, customerId: d.customer_id, city: d.city, recipient: d.recipient,
    phone: d.phone, day: d.day, status: d.status, confirmToken: d.confirm_token, confirmStatus: d.confirm_status, confirmSentAt: d.confirm_sent_at,
  })
  const row = (m: Record<string, unknown>) => ({
    org_id: m.orgId, delivery_id: m.deliveryId, kind: m.kind, to_phone: m.toPhone, wa_id: m.waId ?? null, status: m.status,
    error: m.error ?? null, body: m.body ?? null, created_at: m.createdAt, updated_at: m.updatedAt,
  })
  const log = async (rows: Record<string, unknown>[]) => { check(await sb.from('whatsapp_messages').upsert(rows.map(row), { onConflict: 'wa_id', ignoreDuplicates: true })) }

  return {
    async userFromJwt(jwt: string) {
      const { data, error } = await sb.auth.getUser(jwt)
      if (error || !data.user) return null
      const p = check(await sb.from('profiles').select('org_id, role').eq('id', data.user.id).maybeSingle()) as { org_id: string; role: string } | null
      return p ? { id: data.user.id, orgId: p.org_id, role: p.role } : null
    },
    async org(id: string) { return org(check(await sb.from('organizations').select('*').eq('id', id).single()) as Record<string, unknown>) },
    async autoOrgs() { return (check(await sb.from('organizations').select('*').eq('whatsapp_auto', true)) as Record<string, unknown>[]).map(org) },
    async openDeliveries(orgId: string) {
      const rows = check(await sb.from('deliveries').select('*').eq('org_id', orgId).in('status', OPEN).not('phone', 'is', null).limit(5000)) as Record<string, unknown>[]
      return rows.map(delivery)
    },
    async reminders(orgId: string) {
      const rows = check(await sb.from('whatsapp_messages').select('delivery_id, kind').eq('org_id', orgId).eq('kind', 'reminder')
        .gte('created_at', new Date(Date.now() - 30 * 86400000).toISOString())) as { delivery_id: string; kind: string }[]
      return rows.map((r) => ({ deliveryId: r.delivery_id, kind: r.kind }))
    },
    async customerNames(orgId: string) {
      const rows = check(await sb.from('customers').select('id, name').eq('org_id', orgId)) as { id: string; name: string }[]
      return new Map(rows.map((c) => [c.id, c.name]))
    },
    repo(orgId: string) {
      return {
        async markSent(id: string, token: string, at: string) {
          check(await sb.from('deliveries').update({ confirm_token: token, confirm_status: 'sent', confirm_sent_at: at })
            .eq('org_id', orgId).eq('id', id).is('confirm_status', null))
        },
        log,
      }
    },
    webhook() {
      return {
        async messagesByWaId(ids: string[]) {
          const rows = check(await sb.from('whatsapp_messages').select('wa_id, status').in('wa_id', ids)) as { wa_id: string; status: string }[]
          return rows.map((r) => ({ waId: r.wa_id, status: r.status }))
        },
        async setStatus(waId: string, status: string, error: string | null) {
          check(await sb.from('whatsapp_messages').update({ status, error, updated_at: new Date().toISOString() }).eq('wa_id', waId))
        },
        async lastMessageTo(phone: string) {
          const r = check(await sb.from('whatsapp_messages').select('org_id, delivery_id').eq('to_phone', phone).in('kind', ['confirm', 'reminder'])
            .order('created_at', { ascending: false }).limit(1).maybeSingle()) as { org_id: string; delivery_id: string } | null
          return r ? { orgId: r.org_id, deliveryId: r.delivery_id } : null
        },
        log,
      }
    },
  }
}
