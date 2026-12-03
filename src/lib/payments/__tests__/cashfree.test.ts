import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import crypto from 'crypto'
import {
  getCashfreeConfig,
  verifyCashfreeWebhookSignature,
} from '../cashfree'

describe('Cashfree Payment Helper', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env.CASHFREE_APP_ID = 'TEST_APP_ID'
    process.env.CASHFREE_SECRET_KEY = 'TEST_SECRET_KEY'
    process.env.CASHFREE_ENVIRONMENT = 'sandbox'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('defaults to sandbox base URL', () => {
    const cfg = getCashfreeConfig()
    expect(cfg.env).toBe('sandbox')
    expect(cfg.baseUrl).toBe('https://sandbox.cashfree.com/pg')
  })

  it('verifies valid Cashfree webhook signature using raw body + timestamp', () => {
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: { order: { order_id: 'NT-ORD-2026-123456' } },
    })
    const timestamp = '1700000000'
    const validSig = crypto
      .createHmac('sha256', 'TEST_SECRET_KEY')
      .update(`${timestamp}${rawBody}`)
      .digest('base64')

    expect(verifyCashfreeWebhookSignature(rawBody, timestamp, validSig)).toBe(true)
  })

  it('rejects invalid or tampered webhook signature', () => {
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: { order: { order_id: 'NT-ORD-2026-123456' } },
    })
    const timestamp = '1700000000'
    const validSig = crypto
      .createHmac('sha256', 'TEST_SECRET_KEY')
      .update(`${timestamp}${rawBody}`)
      .digest('base64')

    const tamperedBody = rawBody.replace('123456', '999999')
    expect(verifyCashfreeWebhookSignature(tamperedBody, timestamp, validSig)).toBe(false)
    expect(verifyCashfreeWebhookSignature(rawBody, timestamp, 'invalid_sig')).toBe(false)
    expect(verifyCashfreeWebhookSignature(rawBody, null, validSig)).toBe(false)
  })
})
