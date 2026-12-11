import { describe, it, expect, beforeEach } from 'vitest'
import crypto from 'crypto'
import { GET, POST } from '@/app/api/whatsapp/webhook/route'

describe('Meta WhatsApp Webhook', () => {
  beforeEach(() => {
    process.env.META_WHATSAPP_VERIFY_TOKEN = 'test_verify_token'
    process.env.META_APP_SECRET = 'test_app_secret'
  })

  it('verifies GET challenge when hub.verify_token matches', async () => {
    const req = new Request(
      'https://nutytales.com/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=test_verify_token&hub.challenge=123456'
    )
    const res = await GET(req)
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('123456')
  })

  it('rejects GET challenge when hub.verify_token mismatches', async () => {
    const req = new Request(
      'https://nutytales.com/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge=123456'
    )
    const res = await GET(req)
    expect(res.status).toBe(403)
  })

  it('rejects POST with invalid X-Hub-Signature-256', async () => {
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] })
    const req = new Request('https://nutytales.com/api/whatsapp/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': 'sha256=0000000000000000000000000000000000000000000000000000000000000000',
      },
      body,
    })
    const res = await POST(req)
    expect(res.status).toBe(401)
  })

  it('accepts POST with valid X-Hub-Signature-256', async () => {
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] })
    const sig =
      'sha256=' +
      crypto.createHmac('sha256', 'test_app_secret').update(body).digest('hex')

    const req = new Request('https://nutytales.com/api/whatsapp/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': sig,
      },
      body,
    })
    const res = await POST(req)
    expect(res.status).toBe(200)
  })
})
