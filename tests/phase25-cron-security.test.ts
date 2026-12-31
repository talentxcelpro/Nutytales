import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { isValidCronRequest } from '../src/lib/auth/cron-auth'
import { GET as merchantDailyGet } from '../src/app/api/cron/merchant-daily/route'
import { GET as indexNowGet } from '../src/app/api/cron/indexnow/route'
import { POST as reorderPost } from '../src/app/api/cron/reorder-reminders/route'

describe('Phase 2.5 Cron Security Hardening', () => {
  const ORIGINAL_ENV = { ...process.env }

  beforeEach(() => {
    vi.restoreAllMocks()
    process.env.CRON_SECRET = 'super_secure_test_cron_secret_2026'
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
    process.env.RESEND_API_KEY = 're_test_key'
  })

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV }
  })

  it('fails closed when CRON_SECRET is unset', () => {
    delete process.env.CRON_SECRET
    const req = new Request('https://nutytales.com/api/cron/merchant-daily', {
      headers: { Authorization: 'Bearer anything' },
    })
    expect(isValidCronRequest(req)).toBe(false)
  })

  it('rejects missing, invalid, fallback query token, and spoofed x-vercel-cron headers', async () => {
    const missing = new NextRequest('https://nutytales.com/api/cron/indexnow')
    const wrong = new NextRequest('https://nutytales.com/api/cron/indexnow', {
      headers: { Authorization: 'Bearer wrong_secret' },
    })
    const fallback = new NextRequest('https://nutytales.com/api/cron/indexnow?token=nutytales_daily_index')
    const spoofed = new NextRequest('https://nutytales.com/api/cron/indexnow', {
      headers: { 'x-vercel-cron': '1' },
    })

    expect((await indexNowGet(missing)).status).toBe(401)
    expect((await indexNowGet(wrong)).status).toBe(401)
    expect((await indexNowGet(fallback)).status).toBe(401)
    expect((await indexNowGet(spoofed)).status).toBe(401)
  })

  it('protects merchant-daily and succeeds with valid CRON_SECRET', async () => {
    const unauth = new NextRequest('https://nutytales.com/api/cron/merchant-daily')
    expect((await merchantDailyGet(unauth)).status).toBe(401)

    const authed = new NextRequest('https://nutytales.com/api/cron/merchant-daily', {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    })
    const res = await merchantDailyGet(authed)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.report.feedQualityScore).toBe(100)
  })

  it('reorder-reminders fails closed without auth, queries store_orders, and skips duplicates pre-send', async () => {
    const unauth = new NextRequest('https://nutytales.com/api/cron/reorder-reminders', { method: 'POST' })
    expect((await reorderPost(unauth)).status).toBe(401)

    const resendCalls: string[] = []
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/rest/v1/store_orders')) {
        return new Response(
          JSON.stringify([
            { id: 'ord-already-sent', order_number: 'NT-ORD-2026-100', customer_email: 'a@example.com', customer_name: 'A' },
          ]),
          { status: 200 }
        )
      }
      if (url.includes('/rest/v1/reorder_reminders_sent?order_id=')) {
        return new Response(JSON.stringify([{ order_id: 'ord-already-sent' }]), { status: 200 })
      }
      if (url.includes('api.resend.com/emails')) {
        resendCalls.push(url)
        return new Response(JSON.stringify({ id: 'email-1' }), { status: 200 })
      }
      return new Response('{}', { status: 200 })
    })

    const authed = new NextRequest('https://nutytales.com/api/cron/reorder-reminders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    })
    const res = await reorderPost(authed)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ processed: 1, sent: 0, skippedDuplicate: 1 })
    expect(resendCalls).toHaveLength(0)
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/rest/v1/store_orders'))).toBe(true)
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/rest/v1/orders?'))).toBe(false)
  })
})
