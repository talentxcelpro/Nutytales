import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'

function buildRecoveryWhatsAppUrl(productName: string, paymentId: string) {
  const text = `Hi Nuty Tales, my payment failed for ${productName} (Payment ID: ${paymentId}). Please share a fresh UPI/Card payment link.`
  return `https://wa.me/919717161809?text=${encodeURIComponent(text)}`
}

async function logFailedPaymentToSupabase(record: {
  razorpay_payment_id: string
  razorpay_order_id: string | null
  email: string | null
  contact: string | null
  amount_inr: number
  error_code: string | null
  error_description: string | null
  product_name: string
}) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) return

  await fetch(`${supabaseUrl}/rest/v1/failed_payments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(record),
  }).catch((err) => console.error('[Razorpay Webhook] Supabase log error:', err))
}

async function sendRecoveryEmail({
  to,
  productName,
  amountInr,
  paymentId,
  whatsappUrl,
}: {
  to: string
  productName: string
  amountInr: number
  paymentId: string
  whatsappUrl: string
}) {
  const resendKey = process.env.RESEND_API_KEY
  if (!resendKey) {
    console.info('[Razorpay Webhook] RESEND_API_KEY not set; skipping recovery email for', to)
    return
  }

  const retryUrl = 'https://nutytales.com/checkout'
  const html = `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1A1614;">
      <h2>Complete your NutyTales order</h2>
      <p>We noticed your payment of <strong>₹${amountInr.toLocaleString('en-IN')}</strong> for <strong>${productName}</strong> (Ref: ${paymentId}) did not go through.</p>
      <p>You can retry your payment in one click or request a fresh UPI/Card link on WhatsApp:</p>
      <p style="margin:24px 0;">
        <a href="${retryUrl}" style="background:#176B68;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;margin-right:12px;">Retry Checkout</a>
        <a href="${whatsappUrl}" style="background:#25D366;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Get UPI Link on WhatsApp</a>
      </p>
      <p style="font-size:12px;color:#666;">Need help? Reply to this email or message us on WhatsApp at +91 97171 61809.</p>
    </div>
  `

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${resendKey}`,
    },
    body: JSON.stringify({
      from: process.env.RECOVERY_EMAIL_FROM || 'NutyTales <orders@nutytales.com>',
      to: [to],
      subject: `Payment incomplete for ${productName} — Retry via UPI/Card`,
      html,
    }),
  }).catch((err) => console.error('[Razorpay Webhook] Email send error:', err))
}

export async function POST(req: NextRequest) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })
  }

  const signature = req.headers.get('x-razorpay-signature')
  if (!signature) {
    return NextResponse.json({ error: 'Missing signature' }, { status: 400 })
  }

  const rawBody = await req.text()
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')

  const sigBuf = Buffer.from(signature)
  const expBuf = Buffer.from(expected)
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  const payload = JSON.parse(rawBody)
  if (payload?.event !== 'payment.failed') {
    return NextResponse.json({ received: true, ignored: payload?.event })
  }

  const payment = payload?.payload?.payment?.entity || {}
  const paymentId: string = payment.id || 'UNKNOWN'
  const orderId: string | null = payment.order_id || null
  const email: string | null = payment.email || null
  const contact: string | null = payment.contact || null
  const amountInr = Math.round((Number(payment.amount) || 0) / 100)
  const productName: string =
    payment.notes?.product_name || payment.description || 'NutyTales Dry Fruits Order'

  await logFailedPaymentToSupabase({
    razorpay_payment_id: paymentId,
    razorpay_order_id: orderId,
    email,
    contact,
    amount_inr: amountInr,
    error_code: payment.error_code || null,
    error_description: payment.error_description || null,
    product_name: productName,
  })

  if (email) {
    const whatsappUrl = buildRecoveryWhatsAppUrl(productName, paymentId)
    await sendRecoveryEmail({
      to: email,
      productName,
      amountInr,
      paymentId,
      whatsappUrl,
    })
  }

  return NextResponse.json({ received: true, recovered: Boolean(email) })
}
