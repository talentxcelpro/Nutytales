// ─── NutyTales — Cloudflare Worker WhatsApp Webhook Gateway ──────────────────
// Deployed at: https://nutytales-whatsapp-webhook.<SUBDOMAIN>.workers.dev/webhook
// Graph API: v27.0 | Phone Number ID: 320969971109407

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void
}

export interface Env {
  META_APP_SECRET: string
  META_WHATSAPP_VERIFY_TOKEN: string
  META_WHATSAPP_ACCESS_TOKEN: string
  META_WHATSAPP_PHONE_NUMBER_ID: string
  META_GRAPH_API_VERSION: string
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

async function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): Promise<boolean> {
  if (!signatureHeader || !appSecret || !signatureHeader.startsWith('sha256=')) {
    return false
  }
  const expectedHex = signatureHeader.slice(7).toLowerCase()
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody))
  const computedHex = Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

  if (computedHex.length !== expectedHex.length) return false
  let diff = 0
  for (let i = 0; i < computedHex.length; i++) {
    diff |= computedHex.charCodeAt(i) ^ expectedHex.charCodeAt(i)
  }
  return diff === 0
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 3
): Promise<Response> {
  let lastErr: unknown
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const res = await fetch(url, init)
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return res
      }
      lastErr = new Error(`HTTP ${res.status}`)
    } catch (err) {
      lastErr = err
    }
    if (attempt < maxRetries - 1) {
      await new Promise((r) => setTimeout(r, 300 * Math.pow(2, attempt)))
    }
  }
  throw lastErr
}

async function supabaseRest(
  env: Env,
  path: string,
  method: 'GET' | 'POST' | 'PATCH',
  body?: unknown,
  prefer?: string
): Promise<Response> {
  const headers: Record<string, string> = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  }
  if (prefer) headers['Prefer'] = prefer

  return fetchWithRetry(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'nutytales-whatsapp-webhook', apiVersion: env.META_GRAPH_API_VERSION || 'v27.0' })
    }

    if (url.pathname !== '/webhook') {
      return new Response('Not Found', { status: 404 })
    }

    // ── GET: Meta Webhook Verification ────────────────────────────────────────
    if (request.method === 'GET') {
      const mode = url.searchParams.get('hub.mode')
      const token = url.searchParams.get('hub.verify_token')
      const challenge = url.searchParams.get('hub.challenge')

      if (mode === 'subscribe' && token && token === env.META_WHATSAPP_VERIFY_TOKEN) {
        return new Response(challenge || '', {
          status: 200,
          headers: { 'Content-Type': 'text/plain' },
        })
      }
      return new Response('Forbidden', { status: 403 })
    }

    // ── POST: Meta Webhook Reception ──────────────────────────────────────────
    if (request.method === 'POST') {
      const rawBody = await request.text()
      const signature = request.headers.get('x-hub-signature-256')

      const valid = await verifyMetaSignature(rawBody, signature, env.META_APP_SECRET)
      if (!valid) {
        return Response.json({ error: 'Invalid webhook signature' }, { status: 401 })
      }

      let payload: any
      try {
        payload = JSON.parse(rawBody)
      } catch {
        return Response.json({ error: 'Malformed JSON' }, { status: 400 })
      }

      if (payload?.object !== 'whatsapp_business_account') {
        return Response.json({ ignored: true }, { status: 200 })
      }

      ctx.waitUntil(processWebhookPayload(payload, env))
      return Response.json({ received: true }, { status: 200 })
    }

    return new Response('Method Not Allowed', { status: 405 })
  },
}

async function processWebhookPayload(payload: any, env: Env): Promise<void> {
  const entries = Array.isArray(payload.entry) ? payload.entry : []
  for (const entry of entries) {
    const changes = Array.isArray(entry.changes) ? entry.changes : []
    for (const change of changes) {
      const value = change?.value
      if (!value) continue

      const messages = Array.isArray(value.messages) ? value.messages : []
      for (const msg of messages) {
        const eventKey = `msg_${msg.id}`
        const dupRes = await supabaseRest(
          env,
          `whatsapp_webhook_events?event_id=eq.${encodeURIComponent(eventKey)}&select=id`,
          'GET'
        )
        const existing = (await dupRes.json().catch(() => [])) as any[]
        if (Array.isArray(existing) && existing.length > 0) continue

        await supabaseRest(env, 'whatsapp_webhook_events', 'POST', {
          event_id: eventKey,
          event_type: 'message',
          payload: msg,
          processed_at: new Date().toISOString(),
        })

        const fromPhone = String(msg.from || '').replace(/\D/g, '')
        const textBody = msg.text?.body || msg.button?.text || ''
        const lower = textBody.trim().toLowerCase()
        const isOptOut = lower === 'stop' || lower === 'unsubscribe'

        if (fromPhone) {
          await supabaseRest(
            env,
            'whatsapp_contacts',
            'POST',
            {
              phone: fromPhone,
              opt_in_status: isOptOut ? 'opted_out' : 'opted_in',
              last_inbound_at: new Date().toISOString(),
            },
            'resolution=merge-duplicates'
          )
        }

        await supabaseRest(env, 'whatsapp_messages', 'POST', {
          wa_message_id: msg.id,
          direction: 'inbound',
          phone: fromPhone,
          message_type: msg.type || 'text',
          content: textBody,
          status: 'received',
          raw_payload: msg,
        })
      }

      const statuses = Array.isArray(value.statuses) ? value.statuses : []
      for (const st of statuses) {
        const eventKey = `status_${st.id}_${st.status}`
        const dupRes = await supabaseRest(
          env,
          `whatsapp_webhook_events?event_id=eq.${encodeURIComponent(eventKey)}&select=id`,
          'GET'
        )
        const existing = (await dupRes.json().catch(() => [])) as any[]
        if (Array.isArray(existing) && existing.length > 0) continue

        await supabaseRest(env, 'whatsapp_webhook_events', 'POST', {
          event_id: eventKey,
          event_type: `status_${st.status}`,
          payload: st,
          processed_at: new Date().toISOString(),
        })

        await supabaseRest(
          env,
          `whatsapp_messages?wa_message_id=eq.${encodeURIComponent(st.id)}`,
          'PATCH',
          {
            status: st.status,
            updated_at: new Date().toISOString(),
          }
        )
      }
    }
  }
}
