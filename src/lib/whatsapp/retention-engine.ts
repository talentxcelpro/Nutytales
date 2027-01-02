// ─── NutyTales Customer Retention & Follow-Up Engine ─────────────────────────
// Integrated into existing WhatsApp Commerce OS (ops_job_queue + Supabase).
// Respects Meta's 24-hour customer service window, template approval status,
// explicit opt-out/STOP, and intelligent suppression on reply/pay/order/takeover.

import { getSupabaseAdmin } from '@/lib/supabase'
import { enqueueOpsJob } from './ops-controller'

export type FollowUpStage = '2h' | '4h' | '24h' | '48h' | '7d' | '15d' | '25d' | '30d'

export type CustomerSegment =
  | 'new_enquiry'
  | 'interested_no_purchase'
  | 'product_selected'
  | 'checkout_abandoned'
  | 'payment_pending'
  | 'first_time_paid'
  | 'repeat_customer'
  | 'high_value'
  | 'inactive'
  | 'opted_out'

export interface RetentionTemplateSpec {
  name: string
  category: 'UTILITY' | 'MARKETING'
  stage: FollowUpStage
  language: 'en' | 'hi'
  approvalStatus: 'APPROVED' | 'PENDING_META_APPROVAL' | 'REJECTED'
  bodyExample: string
}

export const RETENTION_TEMPLATES: RetentionTemplateSpec[] = [
  {
    name: 'nutytales_2hr_reminder',
    category: 'UTILITY',
    stage: '2h',
    language: 'en',
    approvalStatus: 'PENDING_META_APPROVAL',
    bodyExample: 'Hi {{1}}, still thinking about {{2}}? Fresh packs are ready to dispatch. Reply here if you need help!',
  },
  {
    name: 'nutytales_4hr_product_assistance',
    category: 'UTILITY',
    stage: '4h',
    language: 'en',
    approvalStatus: 'PENDING_META_APPROVAL',
    bodyExample: 'Hi {{1}}, we noticed your interest in {{2}}. Need help choosing between pack sizes or grades? Reply anytime!',
  },
  {
    name: 'nutytales_24hr_reengagement',
    category: 'MARKETING',
    stage: '24h',
    language: 'en',
    approvalStatus: 'PENDING_META_APPROVAL',
    bodyExample: 'Hi {{1}}, your NutyTales favorites ({{2}}) are back in fresh stock with free delivery above ₹1,500.',
  },
  {
    name: 'nutytales_48hr_final_followup',
    category: 'MARKETING',
    stage: '48h',
    language: 'en',
    approvalStatus: 'PENDING_META_APPROVAL',
    bodyExample: 'Final reminder from NutyTales for {{1}}. View {{2}} anytime at https://nutytales.com — reply STOP to opt out.',
  },
  {
    name: 'nutytales_pending_payment_reminder',
    category: 'UTILITY',
    stage: '2h',
    language: 'en',
    approvalStatus: 'PENDING_META_APPROVAL',
    bodyExample: 'Hi {{1}}, your order {{2}} payment is still pending. Complete it safely via your Razorpay link here: {{3}}',
  },
  {
    name: 'nutytales_repeat_customer_offer',
    category: 'MARKETING',
    stage: '30d',
    language: 'en',
    approvalStatus: 'PENDING_META_APPROVAL',
    bodyExample: 'Hi {{1}}, ready to restock your NutyTales {{2}}? Order fresh harvest packs in one tap at https://nutytales.com.',
  },
]

const STAGE_DELAY_MS: Record<FollowUpStage, number> = {
  '2h': 2 * 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '48h': 48 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '15d': 15 * 24 * 60 * 60 * 1000,
  '25d': 25 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
}

export function isWithin24HourWindow(lastCustomerMessageAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - lastCustomerMessageAt.getTime() < 24 * 60 * 60 * 1000
}

export function canSendFollowUp(params: {
  stage: FollowUpStage
  lastCustomerMessageAt: Date
  optedOut: boolean
  humanTakeover: boolean
  hasPaidOrderAfterMessage: boolean
  approvedTemplates?: Set<string>
  now?: Date
}): { allowed: boolean; reason?: string; requiresTemplate: boolean; templateName?: string } {
  if (params.optedOut) return { allowed: false, reason: 'opted_out', requiresTemplate: false }
  if (params.humanTakeover) return { allowed: false, reason: 'human_takeover', requiresTemplate: false }
  if (params.hasPaidOrderAfterMessage && ['2h', '4h', '24h', '48h'].includes(params.stage)) {
    return { allowed: false, reason: 'already_purchased', requiresTemplate: false }
  }

  const inWindow = isWithin24HourWindow(params.lastCustomerMessageAt, params.now)
  const template = RETENTION_TEMPLATES.find((t) => t.stage === params.stage)
  const requiresTemplate = !inWindow || ['24h', '48h', '7d', '15d', '25d', '30d'].includes(params.stage)

  if (requiresTemplate) {
    const approved = params.approvedTemplates || getApprovedTemplatesFromEnv()
    if (!template || !approved.has(template.name)) {
      return {
        allowed: false,
        reason: 'template_not_approved',
        requiresTemplate: true,
        templateName: template?.name,
      }
    }
    return { allowed: true, requiresTemplate: true, templateName: template.name }
  }

  return { allowed: true, requiresTemplate: false, templateName: template?.name }
}

export function getApprovedTemplatesFromEnv(): Set<string> {
  return new Set(
    (process.env.WHATSAPP_APPROVED_TEMPLATES || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  )
}

export function buildContextualFollowUpMessage(params: {
  stage: FollowUpStage
  intent: string
  language: 'en' | 'hi'
  productName?: string
  paymentUrl?: string
}): string {
  const { stage, intent, language, productName = 'Royal Medjool Khajoor', paymentUrl } = params
  const hi = language === 'hi'

  if (intent === 'payment_pending' && paymentUrl) {
    return hi
      ? `Aapke order ka payment pending hai. Secure UPI/Card link: ${paymentUrl} — confirm hote hi dispatch aur tracking yahi milega.`
      : `Your order payment is still pending. Complete it safely via UPI/Card here: ${paymentUrl} — tracking will be shared right here after payment.`
  }
  if (intent === 'objection_authenticity') {
    return hi
      ? 'NutyTales valid FSSAI registration (#22724441000048) ke saath fresh direct-origin dry fruits supply karta hai. Koi bhi sawaal ho to reply karein!'
      : 'NutyTales supplies authentic direct-origin dry fruits under valid FSSAI registration (#22724441000048). Reply anytime if you have questions!'
  }
  if (intent.includes('cashew') || intent.includes('kaju')) {
    return hi
      ? `Aapne Kaju dekha tha — fresh whole packs ready hain. Order ke liye dekhein: https://nutytales.com/cashews`
      : `Still considering our whole Cashews (Kaju)? View fresh packs and prices here: https://nutytales.com/cashews`
  }
  if (intent.includes('medjool') || intent.includes('dates')) {
    return stage === '4h'
      ? hi
        ? 'Normal 1kg (₹1,499) daily family use ke liye best hai, aur XL Jumbo 1kg (₹1,899) bada fleshy size hai. Dono par Free delivery hai: https://nutytales.com/dates'
        : 'Normal 1kg (₹1,499) is great for daily use, while XL Jumbo 1kg (₹1,899) is larger and plumper. Both include Free delivery: https://nutytales.com/dates'
      : hi
      ? 'Royal Medjool Khajoor abhi fresh stock mein hai (Normal ₹1,499 / XL Jumbo ₹1,899). Order karne ke liye yahan dekhein: https://nutytales.com/dates'
      : 'Royal Medjool Khajoor is in fresh stock (Normal ₹1,499 / XL Jumbo ₹1,899). Order here: https://nutytales.com/dates'
  }
  return hi
    ? `${productName} abhi stock mein hai. Order ya kisi madad ke liye yahan reply karein: https://nutytales.com/shop`
    : `${productName} is available in fresh stock. Reply anytime or order here: https://nutytales.com/shop`
}

export function classifyCustomerSegment(params: {
  optedOut: boolean
  paidOrderCount: number
  totalSpentInr: number
  hasPendingPayment: boolean
  checkoutAbandoned: boolean
  hasSelectedProduct: boolean
  daysSinceLastMessage: number
}): CustomerSegment {
  if (params.optedOut) return 'opted_out'
  if (params.totalSpentInr >= 5000) return 'high_value'
  if (params.paidOrderCount >= 2) return 'repeat_customer'
  if (params.paidOrderCount === 1) return 'first_time_paid'
  if (params.hasPendingPayment) return 'payment_pending'
  if (params.checkoutAbandoned) return 'checkout_abandoned'
  if (params.hasSelectedProduct) return 'product_selected'
  if (params.daysSinceLastMessage > 14) return 'inactive'
  if (params.daysSinceLastMessage <= 1) return 'new_enquiry'
  return 'interested_no_purchase'
}

export async function suppressPendingFollowUps(phone: string, reason: string): Promise<number> {
  const supabase = getSupabaseAdmin()
  if (!supabase) return 0
  try {
    const { data, error } = await supabase
      .from('ops_job_queue')
      .update({
        status: 'CANCELLED',
        last_error: `suppressed:${reason}`,
        updated_at: new Date().toISOString(),
      })
      .eq('job_type', 'retention_followup')
      .in('status', ['PENDING', 'RETRY'])
      .contains('payload', { phone })
      .select('id')
    if (error) return 0
    return Array.isArray(data) ? data.length : 0
  } catch {
    return 0
  }
}

export async function scheduleRetentionFollowUps(params: {
  phone: string
  intent: string
  language: 'en' | 'hi'
  productName?: string
  paymentUrl?: string
  stages: FollowUpStage[]
  interactionId: string
  now?: Date
}): Promise<number> {
  const baseTime = params.now || new Date()
  let scheduled = 0
  for (const stage of params.stages) {
    const runAt = new Date(baseTime.getTime() + STAGE_DELAY_MS[stage]).toISOString()
    const message = buildContextualFollowUpMessage({
      stage,
      intent: params.intent,
      language: params.language,
      productName: params.productName,
      paymentUrl: params.paymentUrl,
    })
    const res = await enqueueOpsJob({
      brandId: 'nutytales',
      jobType: 'retention_followup',
      payload: {
        phone: params.phone,
        stage,
        intent: params.intent,
        language: params.language,
        timezone: 'Asia/Kolkata',
        message,
        runAt,
      },
      idempotencyKey: `retention_${params.phone}_${params.interactionId}_${stage}`,
    })
    if (res?.enqueued) scheduled += 1
  }
  return scheduled
}
