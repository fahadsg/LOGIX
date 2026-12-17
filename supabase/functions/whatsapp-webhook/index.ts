// Meta's WhatsApp webhook: delivery receipts (sent, delivered, read, failed) and customers' replies.
// Callback URL: https://<project>.supabase.co/functions/v1/whatsapp-webhook (see docs/WHATSAPP_SETUP.md).
import { handleWebhook } from '../_shared/handlers.js'
import { makeDb } from '../_shared/db.ts'

const env = Deno.env.toObject()
const db = makeDb()

Deno.serve((req) => handleWebhook(req, { env, db }))
