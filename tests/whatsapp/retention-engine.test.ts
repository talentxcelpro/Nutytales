import { describe, it, expect } from 'vitest'
import {
  RETENTION_TEMPLATES,
  isWithin24HourWindow,
  canSendFollowUp,
  buildContextualFollowUpMessage,
  classifyCustomerSegment,
} from '@/lib/whatsapp/retention-engine'

describe('NutyTales Customer Retention Engine', () => {
  const now = new Date('2027-01-02T12:00:00Z')

  it('defines all 6 required WhatsApp retention templates', () => {
    const names = RETENTION_TEMPLATES.map((t) => t.name)
    expect(names).toContain('nutytales_2hr_reminder')
    expect(names).toContain('nutytales_4hr_product_assistance')
    expect(names).toContain('nutytales_24hr_reengagement')
    expect(names).toContain('nutytales_48hr_final_followup')
    expect(names).toContain('nutytales_pending_payment_reminder')
    expect(names).toContain('nutytales_repeat_customer_offer')
  })

  it('allows free-form 2h reminder inside 24h window', () => {
    const lastMsg = new Date(now.getTime() - 2 * 60 * 60 * 1000)
    expect(isWithin24HourWindow(lastMsg, now)).toBe(true)
    const res = canSendFollowUp({
      stage: '2h',
      lastCustomerMessageAt: lastMsg,
      optedOut: false,
      humanTakeover: false,
      hasPaidOrderAfterMessage: false,
      now,
    })
    expect(res.allowed).toBe(true)
    expect(res.requiresTemplate).toBe(false)
  })

  it('blocks unapproved templates outside 24h window and for 24h/48h/post-purchase stages', () => {
    const lastMsg = new Date(now.getTime() - 30 * 60 * 60 * 1000)
    const blocked = canSendFollowUp({
      stage: '48h',
      lastCustomerMessageAt: lastMsg,
      optedOut: false,
      humanTakeover: false,
      hasPaidOrderAfterMessage: false,
      approvedTemplates: new Set(),
      now,
    })
    expect(blocked.allowed).toBe(false)
    expect(blocked.reason).toBe('template_not_approved')

    const allowed = canSendFollowUp({
      stage: '48h',
      lastCustomerMessageAt: lastMsg,
      optedOut: false,
      humanTakeover: false,
      hasPaidOrderAfterMessage: false,
      approvedTemplates: new Set(['nutytales_48hr_final_followup']),
      now,
    })
    expect(allowed.allowed).toBe(true)
    expect(allowed.requiresTemplate).toBe(true)
  })

  it('suppresses follow-ups on opt-out, human takeover, and already purchased', () => {
    const lastMsg = new Date(now.getTime() - 2 * 60 * 60 * 1000)
    expect(
      canSendFollowUp({ stage: '2h', lastCustomerMessageAt: lastMsg, optedOut: true, humanTakeover: false, hasPaidOrderAfterMessage: false, now }).reason
    ).toBe('opted_out')
    expect(
      canSendFollowUp({ stage: '2h', lastCustomerMessageAt: lastMsg, optedOut: false, humanTakeover: true, hasPaidOrderAfterMessage: false, now }).reason
    ).toBe('human_takeover')
    expect(
      canSendFollowUp({ stage: '4h', lastCustomerMessageAt: lastMsg, optedOut: false, humanTakeover: false, hasPaidOrderAfterMessage: true, now }).reason
    ).toBe('already_purchased')
  })

  it('generates contextual follow-up messages per intent (Medjool, Kaju, Authenticity, Payment)', () => {
    expect(buildContextualFollowUpMessage({ stage: '4h', intent: 'step1_medjool', language: 'en' })).toContain('XL Jumbo')
    expect(buildContextualFollowUpMessage({ stage: '2h', intent: 'product_cashew', language: 'en' })).toContain('/cashews')
    expect(buildContextualFollowUpMessage({ stage: '2h', intent: 'objection_authenticity', language: 'en' })).toContain('22724441000048')
    expect(
      buildContextualFollowUpMessage({ stage: '2h', intent: 'payment_pending', language: 'en', paymentUrl: 'https://rzp.io/rzp/test' })
    ).toContain('https://rzp.io/rzp/test')
  })

  it('classifies customer segments accurately', () => {
    expect(classifyCustomerSegment({ optedOut: true, paidOrderCount: 3, totalSpentInr: 9000, hasPendingPayment: false, checkoutAbandoned: false, hasSelectedProduct: false, daysSinceLastMessage: 1 })).toBe('opted_out')
    expect(classifyCustomerSegment({ optedOut: false, paidOrderCount: 3, totalSpentInr: 6000, hasPendingPayment: false, checkoutAbandoned: false, hasSelectedProduct: false, daysSinceLastMessage: 1 })).toBe('high_value')
    expect(classifyCustomerSegment({ optedOut: false, paidOrderCount: 2, totalSpentInr: 2998, hasPendingPayment: false, checkoutAbandoned: false, hasSelectedProduct: false, daysSinceLastMessage: 1 })).toBe('repeat_customer')
    expect(classifyCustomerSegment({ optedOut: false, paidOrderCount: 1, totalSpentInr: 1499, hasPendingPayment: false, checkoutAbandoned: false, hasSelectedProduct: false, daysSinceLastMessage: 1 })).toBe('first_time_paid')
    expect(classifyCustomerSegment({ optedOut: false, paidOrderCount: 0, totalSpentInr: 0, hasPendingPayment: true, checkoutAbandoned: false, hasSelectedProduct: false, daysSinceLastMessage: 1 })).toBe('payment_pending')
    expect(classifyCustomerSegment({ optedOut: false, paidOrderCount: 0, totalSpentInr: 0, hasPendingPayment: false, checkoutAbandoned: true, hasSelectedProduct: false, daysSinceLastMessage: 1 })).toBe('checkout_abandoned')
  })
})
