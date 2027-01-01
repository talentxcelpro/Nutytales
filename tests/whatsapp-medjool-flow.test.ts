import { describe, it, expect } from 'vitest'
import { calculateCartTotals } from '../src/lib/whatsapp/commerce-engine'
import { NutyTalesAiAssistant } from '../src/lib/whatsapp/ai-assistant'

describe('Medjool WhatsApp Commerce Acceptance Criteria', () => {
  it('gives FREE delivery for both Royal Medjool Normal 1kg (₹1,499) and XL Jumbo 1kg (₹1,899)', () => {
    const normal = calculateCartTotals([
      {
        productId: 'dat-001',
        slug: 'medjool-dates-premium',
        name: 'Royal Medjool Dates (Normal)',
        variantLabel: '1 kg',
        unitPrice: 1499,
        quantity: 1,
      },
    ])
    expect(normal.subtotal).toBe(1499)
    expect(normal.shipping).toBe(0)
    expect(normal.total).toBe(1499)

    const xl = calculateCartTotals([
      {
        productId: 'dat-001-xl',
        slug: 'royal-medjool-dates-xl-jumbo',
        name: 'Royal Medjool Dates (XL Jumbo)',
        variantLabel: '1 kg',
        unitPrice: 1899,
        quantity: 1,
      },
    ])
    expect(xl.shipping).toBe(0)
    expect(xl.total).toBe(1899)
  })

  it('never treats "2" as order tracking and never pushes B2B on "I can\'t buy in bulk, 1kg for home"', async () => {
    const reply2 = await NutyTalesAiAssistant.processMessage({
      contactId: 'c1',
      conversationId: 'v1',
      incomingText: '2',
      customerPhone: '+919999999999',
    })
    expect(reply2.detectedIntent).not.toBe('order_tracking_query')
    expect(reply2.replyText).toContain('1,899')

    const retailBulkNeg = await NutyTalesAiAssistant.processMessage({
      contactId: 'c1',
      conversationId: 'v1',
      incomingText: "I can't buy in bulk, 1kg for home",
      customerPhone: '+919999999999',
    })
    expect(retailBulkNeg.detectedIntent).not.toBe('wholesale_inquiry')
    expect(retailBulkNeg.replyText.toLowerCase()).not.toContain('10kg to 100+')
  })
})
