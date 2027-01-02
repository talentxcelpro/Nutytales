import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NutyTalesAiAssistant } from '@/lib/whatsapp/ai-assistant'
import {
  calculateCartTotals,
  isValidIndianPincode,
  searchLiveCatalogue,
} from '@/lib/whatsapp/commerce-engine'

vi.mock('@/lib/whatsapp/db', () => ({
  WhatsAppDbService: {
    updateConversationStatus: vi.fn().mockResolvedValue(undefined),
  },
}))

const baseCtx = {
  contactId: 'c_test_1',
  conversationId: 'conv_test_1',
  customerPhone: '+919999999999',
  customerName: 'Test Buyer',
}

describe('NutyTales WhatsApp Sales & Conversion Engine', () => {
  beforeEach(() => {
    delete process.env.COD_ENABLED
  })

  it('handles Royal Medjool Normal (1) and XL Jumbo (2) selections accurately', async () => {
    const r1 = await NutyTalesAiAssistant.processMessage({ ...baseCtx, incomingText: '1' })
    expect(r1.detectedIntent).toBe('product_enquiry')
    expect(r1.replyText).toContain('1,499')
    expect(r1.replyText.toLowerCase()).not.toContain('track')

    const r2 = await NutyTalesAiAssistant.processMessage({ ...baseCtx, incomingText: '2' })
    expect(r2.detectedIntent).toBe('product_enquiry')
    expect(r2.replyText).toContain('1,899')
    expect(r2.replyText.toLowerCase()).not.toContain('track')
  })

  it('handles discount/price-too-high objection without inventing fake coupons', async () => {
    const res = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'Any discount? This is too expensive',
    })
    expect(res.detectedIntent).toBe('objection_price')
    expect(res.replyText).toContain('1,499')
    expect(res.replyText).toContain('1,899')
    expect(res.replyText.toLowerCase()).not.toContain('nuty10')
  })

  it('handles authenticity objection truthfully with FSSAI and never claims COA', async () => {
    const res = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'Is this authentic? Do you have lab test COA report?',
    })
    expect(res.detectedIntent).toBe('objection_authenticity')
    expect(res.replyText).toContain('22724441000048')
    expect(res.replyText.toLowerCase()).toContain('do not claim independent')
  })

  it('answers COD objection consistently with Partial COD ₹399 advance terms', async () => {
    const res = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'Cash on delivery available?',
    })
    expect(res.detectedIntent).toBe('cod_inquiry')
    expect(res.replyText).toContain('₹399 advance')
    expect(res.replyText.toLowerCase()).toContain('partial cod')
  })

  it('compares Ajwa vs Medjool accurately', async () => {
    const res = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'What is the difference between Ajwa and Medjool?',
    })
    expect(res.detectedIntent).toBe('product_comparison')
    expect(res.replyText).toContain('Ajwa')
    expect(res.replyText).toContain('Medjool')
  })

  it('maps "kajur" typo to Dates and never Cashews', async () => {
    const res = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'kajur price',
    })
    expect(res.detectedIntent).toBe('product_enquiry')
    expect(res.replyText.toLowerCase()).toContain('medjool')
    expect(res.replyText.toLowerCase()).not.toContain('cashew')
  })

  it('never triggers B2B wholesale pitch for retail negated bulk messages', async () => {
    const res = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: "I can't buy in bulk, I just need 1kg for home",
    })
    expect(res.detectedIntent).not.toBe('wholesale_inquiry')
    expect(res.replyText.toLowerCase()).not.toContain('wholesale division')
  })

  it('does not treat English words STATUS or REFERENCE as order IDs', async () => {
    const s1 = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'My order status pl',
    })
    expect(s1.detectedIntent).toBe('order_tracking_query')
    expect(s1.replyText).not.toContain('?id=STATUS')

    const s2 = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'Track order NT-ORD-2026-769286',
    })
    expect(s2.detectedIntent).toBe('order_tracking')
    expect(s2.replyText).toContain('NT-ORD-2026-769286')
  })

  it('validates Indian 6-digit PIN codes correctly', () => {
    expect(isValidIndianPincode('201304')).toBe(true)
    expect(isValidIndianPincode('001234')).toBe(false)
    expect(isValidIndianPincode('12345')).toBe(false)
    expect(isValidIndianPincode('abc123')).toBe(false)
  })

  it('gives Free Delivery on both 1kg Medjool packs (₹1,499 & ₹1,899) and excludes corporate SKUs', () => {
    const normal = calculateCartTotals([
      { productId: 'dat-001', slug: 'medjool-dates-premium', name: 'Medjool', variantLabel: '1 kg', unitPrice: 1499, quantity: 1 },
    ])
    expect(normal.shipping).toBe(0)
    expect(normal.total).toBe(1499)

    const xl = calculateCartTotals([
      { productId: 'dat-001-xl', slug: 'royal-medjool-dates-xl-jumbo', name: 'Medjool XL', variantLabel: '1 kg', unitPrice: 1899, quantity: 1 },
    ])
    expect(xl.shipping).toBe(0)
    expect(xl.total).toBe(1899)

    const cashews = searchLiveCatalogue('cashew', undefined, 5)
    expect(cashews.some((p) => p.slug.startsWith('corporate-'))).toBe(false)
  })

  it('matches COD typo "dilvery" and location query "kaha se ho"', async () => {
    const cod = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'Cash on dilvery hai?',
    })
    expect(cod.detectedIntent).toBe('cod_inquiry')
    expect(cod.replyText.toLowerCase()).toContain('partial cod')

    const loc = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: '0kaha se ho bhai',
    })
    expect(loc.detectedIntent).toBe('location_info')
    expect(loc.replyText).toContain('Noida')
  })

  it('never assumes Royal Medjool for ambiguous words like Mishmash or unknown text', async () => {
    const m = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'Mishmash',
    })
    expect(m.detectedIntent).toBe('clarification_needed')
    expect(m.replyText.toLowerCase()).toContain('mixed dry fruits')
    expect(m.replyText.toLowerCase()).not.toContain('1,499')

    const u = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'asdfghjkl',
    })
    expect(u.detectedIntent).toBe('general_greeting')
    expect(u.replyText.toLowerCase()).not.toContain('1,499')
  })

  it('never uses a cashew macro image for Kashmiri Kagzi Walnuts', () => {
    const walnut = searchLiveCatalogue('walnut', undefined, 1)[0]
    expect(walnut).toBeDefined()
    expect(walnut.sensory?.secondaryImage || '').not.toContain('cashew')
    expect(walnut.images?.join(' ') || '').toContain('walnuts-pouch-250g.jpg')
  })

  it('escalates immediately to human handover on agent request', async () => {
    const res = await NutyTalesAiAssistant.processMessage({
      ...baseCtx,
      incomingText: 'Please connect me to an agent',
    })
    expect(res.detectedIntent).toBe('human_handover')
    expect(res.requiresHumanHandover).toBe(true)
  })

  it('matches Hindi/English dry-fruit keywords and spelling variants accurately', async () => {
    const cases: Array<[string, string]> = [
      ['kaju rate', 'cashew'],
      ['akhrot price', 'walnut'],
      ['badam', 'almond'],
      ['kishmish', 'raisin'],
      ['anjir', 'fig'],
      ['khubani', 'apricot'],
      ['chilgoza', 'chilgoza'],
      ['zafran', 'saffron'],
    ]
    for (const [query, expected] of cases) {
      const res = await NutyTalesAiAssistant.processMessage({ ...baseCtx, incomingText: query })
      expect(res.detectedIntent).toBe('product_enquiry')
      expect(res.replyText.toLowerCase()).toContain(expected)
    }
  })

  it('ranks exact product category/name matches above Daily Nutrition combo packs in searchLiveCatalogue', () => {
    for (const kw of ['anjeer', 'almond', 'cashew', 'walnut', 'raisin', 'makhana', 'pistachio', 'assortment']) {
      const top = searchLiveCatalogue(kw, undefined, 1)[0]
      expect(top).toBeDefined()
      expect(top.slug).not.toContain('daily-nutrition')
      expect(top.slug).not.toContain('office-goers')
    }
  })
})
