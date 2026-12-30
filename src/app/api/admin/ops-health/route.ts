import { NextResponse } from 'next/server'
import { getOpsHealthSummary } from '@/lib/whatsapp/ops-controller'

export const dynamic = 'force-dynamic'

export async function GET() {
  const ops = await getOpsHealthSummary('nutytales')
  return NextResponse.json({
    success: true,
    brandId: 'nutytales',
    whatsapp: {
      verifyTokenConfigured: Boolean(process.env.META_WHATSAPP_VERIFY_TOKEN || process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN),
      appSecretConfigured: Boolean(process.env.META_APP_SECRET),
      accessTokenConfigured: Boolean(process.env.META_WHATSAPP_ACCESS_TOKEN),
      phoneNumberIdConfigured: Boolean(process.env.META_WHATSAPP_PHONE_NUMBER_ID),
    },
    payments: {
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      cashfreeConfigured: Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY),
    },
    delivery: {
      shadowfaxConfigured: Boolean(process.env.SHADOWFAX_API_TOKEN),
    },
    ops,
  })
}
