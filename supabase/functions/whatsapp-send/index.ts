// Sends delivery confirmations by WhatsApp (Cloud API). Called by the portal ("Send now") and every
// 15 minutes by a Supabase cron job (header x-cron-secret). Secrets: see docs/WHATSAPP_SETUP.md.
import { handleSend } from '../_shared/handlers.js'
import { cloudSend } from '../_shared/whatsapp.js'
import { makeDb } from '../_shared/db.ts'

const env = Deno.env.toObject()
const db = makeDb()
const send = (payload: unknown) => cloudSend(payload, { token: env.WHATSAPP_TOKEN, phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID })

Deno.serve((req) => handleSend(req, { env, db, send }))
