import { describe, it, expect } from 'vitest'
import crypto from 'node:crypto'
import {
  getWelcomeMessage,
  searchLiveCatalogue,
  calculateCartTotals,
  isValidIndianPincode,
} from '../src/lib/whatsapp/commerce-engine'
import { calculateBackoffSeconds } from '../src/lib/whatsapp/ops-controller'
import { MetaCloudApiAdapter } from '../src/lib/whatsapp/provider/meta-cloud-api'

describe('WhatsApp Commerce Engine', () => {
  it('returns English and Hindi welcome messages with interactive buttons', () => {
    const en = getWelcomeMessage('en')
    expect(en.text).toContain('Welcome to NutyTales')
    expect(en.buttons.length).toBe(3)

    const hi = getWelcomeMessage('hi')
    expect(hi.text).toContain('NutyTales')
    expect(hi.buttons.length).toBe(3)
  })

  it('searches live catalogue and respects maxPrice filter', () => {
    const dates = searchLiveCatalogue('dates')
    expect(dates.length).toBeGreaterThan(0)
    expect(dates.every((p) => p.stockStatus !== 'OUT_OF_STOCK')).toBe(true)

    const under500 = searchLiveCatalogue('', 500)
    expect(under500.every((p) => (p.variants?.[0]?.retailPrice ?? p.retailPrice) <= 500)).toBe(true)
  })

  it('calculates cart totals and applies ₹1,500 free shipping threshold accurately', () => {
    const below = calculateCartTotals([
      { productId: '1', slug: 'a', name: 'Test A', variantLabel: '500g', unitPrice: 500, quantity: 2 },
    ])
    expect(below.subtotal).toBe(1000)
    expect(below.shipping).toBe(99)
    expect(below.total).toBe(1099)

    const above = calculateCartTotals([
      { productId: '1', slug: 'a', name: 'Test A', variantLabel: '1kg', unitPrice: 1500, quantity: 1 },
    ])
    expect(above.subtotal).toBe(1500)
    expect(above.shipping).toBe(0)
    expect(above.total).toBe(1500)

    const empty = calculateCartTotals([])
    expect(empty.total).toBe(0)
    expect(empty.shipping).toBe(0)
  })

  it('validates Indian 6-digit PIN codes', () => {
    expect(isValidIndianPincode('201301')).toBe(true)
    expect(isValidIndianPincode('110001')).toBe(true)
    expect(isValidIndianPincode('012345')).toBe(false)
    expect(isValidIndianPincode('12345')).toBe(false)
    expect(isValidIndianPincode('ABCDEF')).toBe(false)
  })
})

describe('Operations Controller Backoff', () => {
  it('applies exponential backoff capped at 3600s', () => {
    expect(calculateBackoffSeconds(1)).toBe(60)
    expect(calculateBackoffSeconds(2)).toBe(120)
    expect(calculateBackoffSeconds(3)).toBe(240)
    expect(calculateBackoffSeconds(10)).toBe(3600)
  })
})

describe('Meta Cloud API Webhook Signature Verification', () => {
  const secret = 'test_meta_app_secret_123'
  const adapter = new MetaCloudApiAdapter({ appSecret: secret })
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] })

  it('accepts a valid HMAC-SHA256 signature', () => {
    const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
    expect(adapter.verifyWebhookSignature(rawBody, sig)).toBe(true)
  })

  it('rejects a tampered signature or missing header', () => {
    expect(adapter.verifyWebhookSignature(rawBody, 'sha256=' + '0'.repeat(64))).toBe(false)
    expect(adapter.verifyWebhookSignature(rawBody, null)).toBe(false)
    expect(adapter.verifyWebhookSignature(rawBody, 'invalid-format')).toBe(false)
  })

  it('parses native WhatsApp catalog order cart payloads', () => {
    const payload: any = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_123',
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: '320969971109407' },
                contacts: [{ wa_id: '919999999999', profile: { name: 'Test Buyer' } }],
                messages: [
                  {
                    from: '919999999999',
                    id: 'wamid.ORDER_TEST_1',
                    timestamp: '1798631000',
                    type: 'order',
                    order: {
                      catalog_id: '1715854052485277',
                      product_items: [
                        { product_retailer_id: 'NT-dat-001-500g', quantity: 1, item_price: 886, currency: 'INR' },
                        { product_retailer_id: 'NT-csw-001-1000g', quantity: 1, item_price: 1450, currency: 'INR' },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    }
    const parsed = adapter.parseWebhookPayload(payload)
    expect(parsed.inboundMessages).toHaveLength(1)
    const msg = parsed.inboundMessages[0]
    expect(msg.type).toBe('order')
    expect(msg.orderItems).toHaveLength(2)
    expect(msg.orderItems?.[0]).toEqual({
      product_retailer_id: 'NT-dat-001-500g',
      quantity: 1,
      item_price: 886,
      currency: 'INR',
    })
  })
})
