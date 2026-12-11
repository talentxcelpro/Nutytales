import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import crypto from 'crypto'
import {
  getCashfreeConfig,
  verifyCashfreeWebhookSignature,
  isWebhookTimestampFresh,
  cashfreeFetch,
} from '../../src/lib/payments/cashfree'
import { calculateShipping } from '../../src/lib/orders/pricing'
import {
  GET as webhookGET,
  POST as webhookPOST,
} from '../../src/app/api/webhooks/cashfree/route'

describe('Cashfree Payment Helper', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env.CASHFREE_APP_ID = 'TEST_APP_ID'
    process.env.CASHFREE_SECRET_KEY = 'TEST_SECRET_KEY'
    process.env.CASHFREE_ENVIRONMENT = 'sandbox'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.restoreAllMocks()
  })

  it('defaults to sandbox base URL', () => {
    const cfg = getCashfreeConfig()
    expect(cfg.env).toBe('sandbox')
    expect(cfg.baseUrl).toBe('https://sandbox.cashfree.com/pg')
  })

  it('verifies valid Cashfree webhook signature using fresh timestamp + raw body', () => {
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: { order: { order_id: 'NT-ORD-2026-123456' } },
    })
    const timestamp = Math.floor(Date.now() / 1000).toString()
    const validSig = crypto
      .createHmac('sha256', 'TEST_SECRET_KEY')
      .update(`${timestamp}${rawBody}`)
      .digest('base64')

    expect(verifyCashfreeWebhookSignature(rawBody, timestamp, validSig)).toBe(true)
  })

  it('rejects expired webhook timestamp (> 300s)', () => {
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: { order: { order_id: 'NT-ORD-2026-123456' } },
    })
    const expiredTs = (Math.floor(Date.now() / 1000) - 301).toString()
    const validSig = crypto
      .createHmac('sha256', 'TEST_SECRET_KEY')
      .update(`${expiredTs}${rawBody}`)
      .digest('base64')

    expect(isWebhookTimestampFresh(expiredTs)).toBe(false)
    expect(verifyCashfreeWebhookSignature(rawBody, expiredTs, validSig)).toBe(false)
  })

  it('rejects invalid or tampered webhook signature', () => {
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: { order: { order_id: 'NT-ORD-2026-123456' } },
    })
    const timestamp = Math.floor(Date.now() / 1000).toString()
    const validSig = crypto
      .createHmac('sha256', 'TEST_SECRET_KEY')
      .update(`${timestamp}${rawBody}`)
      .digest('base64')

    const tamperedBody = rawBody.replace('123456', '999999')
    expect(verifyCashfreeWebhookSignature(tamperedBody, timestamp, validSig)).toBe(false)
    expect(verifyCashfreeWebhookSignature(rawBody, timestamp, 'invalid_sig')).toBe(false)
    expect(verifyCashfreeWebhookSignature(rawBody, null, validSig)).toBe(false)
  })

  it('throws a clear timeout error when Cashfree API times out', async () => {
    const timeoutErr = new Error('The operation was aborted due to timeout')
    timeoutErr.name = 'TimeoutError'
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(timeoutErr)

    await expect(cashfreeFetch('/orders', { timeoutMs: 50 })).rejects.toThrow(
      'Cashfree API request timed out after 50ms'
    )
  })
})

describe('Shipping & Pricing Consistency', () => {
  it('enforces shipping threshold boundaries at ₹999, ₹1,000, ₹1,499, and ₹1,500', () => {
    expect(calculateShipping(0)).toBe(0)
    expect(calculateShipping(999)).toBe(99)
    expect(calculateShipping(1000)).toBe(0)
    expect(calculateShipping(1499)).toBe(0)
    expect(calculateShipping(1500)).toBe(0)
  })

  it('handles FREESHIP coupon with valid (>= ₹499) and invalid (< ₹499) subtotals', () => {
    expect(calculateShipping(498, 'FREESHIP')).toBe(99)
    expect(calculateShipping(499, 'FREESHIP')).toBe(0)
    expect(calculateShipping(800, 'freeship')).toBe(0)
    expect(calculateShipping(800, 'INVALID')).toBe(99)
  })
})

describe('Cashfree Webhook Route', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env.CASHFREE_APP_ID = 'TEST_APP_ID'
    process.env.CASHFREE_SECRET_KEY = 'TEST_SECRET_KEY'
    process.env.CASHFREE_ENVIRONMENT = 'sandbox'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('GET returns 200 ok reachability response', async () => {
    const res = await webhookGET()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok', service: 'cashfree-webhook' })
  })

  it('POST rejects unsigned or invalid-signature requests with 401', async () => {
    const reqUnsigned = new Request('https://example.com/api/webhooks/cashfree', {
      method: 'POST',
      body: JSON.stringify({ type: 'WEBHOOK_TEST' }),
    })
    expect((await webhookPOST(reqUnsigned)).status).toBe(401)

    const reqInvalid = new Request('https://example.com/api/webhooks/cashfree', {
      method: 'POST',
      headers: {
        'x-webhook-timestamp': Math.floor(Date.now() / 1000).toString(),
        'x-webhook-signature': 'invalid_sig',
      },
      body: JSON.stringify({ type: 'WEBHOOK_TEST' }),
    })
    expect((await webhookPOST(reqInvalid)).status).toBe(401)
  })

  it('POST accepts signed WEBHOOK_TEST notification with 200', async () => {
    const rawBody = JSON.stringify({ type: 'WEBHOOK_TEST', data: {} })
    const timestamp = Math.floor(Date.now() / 1000).toString()
    const sig = crypto
      .createHmac('sha256', 'TEST_SECRET_KEY')
      .update(`${timestamp}${rawBody}`)
      .digest('base64')

    const req = new Request('https://example.com/api/webhooks/cashfree', {
      method: 'POST',
      headers: {
        'x-webhook-timestamp': timestamp,
        'x-webhook-signature': sig,
      },
      body: rawBody,
    })
    const res = await webhookPOST(req)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, test: true })
  })

  it('POST rejects signed malformed JSON with 400', async () => {
    const rawBody = '{bad-json'
    const timestamp = Math.floor(Date.now() / 1000).toString()
    const sig = crypto
      .createHmac('sha256', 'TEST_SECRET_KEY')
      .update(`${timestamp}${rawBody}`)
      .digest('base64')

    const req = new Request('https://example.com/api/webhooks/cashfree', {
      method: 'POST',
      headers: {
        'x-webhook-timestamp': timestamp,
        'x-webhook-signature': sig,
      },
      body: rawBody,
    })
    const res = await webhookPOST(req)
    expect(res.status).toBe(400)
  })
})
