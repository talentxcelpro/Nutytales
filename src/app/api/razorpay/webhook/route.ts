// ─── Nuty Tales — Razorpay Webhook Handler ──────────────────────────────────
// POST /api/razorpay/webhook
import { sendMetaCapiPurchase } from '@/lib/meta-capi'
import { sendTransactionalEmail, EMAIL_SENDERS } from '@/lib/email/emailService'
import { paymentConfirmationTemplate } from '@/lib/email/emailTemplates'
//
// Receives asynchronous payment event notifications from Razorpay.
// Verifies HMAC-SHA256 signature using RAZORPAY_WEBHOOK_SECRET against raw request body.
// Enforces durable persistent idempotency across Vercel serverless function instances,
// prevents duplicate order fulfillment, blocks concurrent webhook races,
// and preserves retryability after temporary failures.

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import {
  acquireIdempotencyLock,
  completeIdempotency,
  failIdempotency,
} from '@/lib/payments/idempotency'
import { reconcileVerifiedRazorpayPayment } from '@/lib/orders/razorpay-sync'

const RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET ?? ''

export async function POST(request: Request) {
  let activeEventId: string | null = null

  try {
    if (!RAZORPAY_WEBHOOK_SECRET) {
      console.error('[Razorpay Webhook] RAZORPAY_WEBHOOK_SECRET is not configured.')
      return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })
    }

    const signature = request.headers.get('x-razorpay-signature')
    if (!signature) {
      return NextResponse.json({ error: 'Missing x-razorpay-signature header' }, { status: 400 })
    }

    // Read raw body for exact byte-order HMAC signature verification
    const rawBody = await request.text()

    const expectedSignature = crypto
      .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex')

    let signaturesMatch = false
    try {
      signaturesMatch = crypto.timingSafeEqual(
        Buffer.from(expectedSignature, 'hex'),
        Buffer.from(signature, 'hex')
      )
    } catch {
      signaturesMatch = false
    }

    if (!signaturesMatch) {
      console.warn('[Razorpay Webhook] Invalid webhook signature detected.')
      return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
    }

    const payload = JSON.parse(rawBody)
    const eventId =
      payload.event_id ||
      payload.id ||
      `evt_${payload.event}_${payload.payload?.payment?.entity?.id || payload.created_at}`
    activeEventId = eventId

    // ── Durable Idempotency Enforcement ──────────────────────────────────────
    const lock = await acquireIdempotencyLock(`webhook_${eventId}`, {
      ttlSeconds: 60,
      eventId,
    })

    if (!lock.acquired) {
      if (lock.state === 'COMPLETED') {
        console.info(`[Razorpay Webhook] Duplicate webhook ignored (already completed): ${eventId}`)
        return NextResponse.json({ status: 'already_processed', eventId, duplicate: true })
      }

      if (lock.state === 'PROCESSING') {
        console.warn(`[Razorpay Webhook] Concurrent webhook delivery in progress: ${eventId}`)
        return NextResponse.json({ status: 'processing_concurrent', eventId }, { status: 409 })
      }
    }

    const event = payload.event
    console.info(`[Razorpay Webhook] Processing event: ${event} (ID: ${eventId})`)

    if (event === 'payment.captured' || event === 'order.paid') {
      const payment = payload.payload?.payment?.entity
      const order = payload.payload?.order?.entity
      const razorpayOrderId = payment?.order_id || order?.id
      const internalOrderId =
        payment?.notes?.internal_order_id ||
        payment?.notes?.referenceId ||
        order?.notes?.internal_order_id ||
        order?.notes?.referenceId ||
        null
      const amountInr = typeof payment?.amount === 'number' ? Math.round(payment.amount / 100) : 0
      const razorpayPaymentId = payment?.id
      const amountPaise = payment?.amount || 0
      const customerContact = payment?.contact || ''
      const customerName = payment?.notes?.customer_name || 'Webhook Verified Buyer'
      let resolvedOrderNumber = internalOrderId || razorpayOrderId

      try {
        const { getSupabaseAdmin } = await import('@/lib/supabase')
        const supabase = getSupabaseAdmin()
        if (supabase && razorpayOrderId) {
          // Load server snapshot created during /api/razorpay/create-order (if available)
          const { data: snapRow } = await supabase
            .from('payment_idempotency')
            .select('response_payload')
            .eq('idempotency_key', `order_snapshot_${razorpayOrderId}`)
            .maybeSingle()
          const snap = (snapRow?.response_payload || null) as Record<string, any> | null

          const reconciled = await reconcileVerifiedRazorpayPayment(supabase, {
            razorpayOrderId,
            razorpayPaymentId,
            internalOrderId: internalOrderId || snap?.internalOrderId || null,
            amountInr: amountInr || Number(snap?.totalInr || 0),
            customer: snap?.customer || {
              fullName: customerName,
              email: payment?.email || '',
              phone: customerContact,
              city: payment?.notes?.city || '',
            },
            items: Array.isArray(snap?.items) ? snap.items : [],
            subtotal: snap?.subtotal ?? amountInr,
            discountAmount: snap?.discount ?? 0,
            shippingAmount: snap?.shipping ?? 0,
            couponCode: snap?.couponCode ?? null,
            source: 'razorpay_webhook',
            event,
            paymentMethodDetail: payment?.method || null,
          })
          resolvedOrderNumber = reconciled.orderNumber
        }
      } catch (dbErr: any) {
        console.error('[Razorpay Webhook] Database update error:', dbErr?.message)
      }

      if (resolvedOrderNumber) {
        await sendMetaCapiPurchase({ orderId: resolvedOrderNumber, valueInr: amountInr })
        const customerEmail = payment?.email || payment?.notes?.customer_email
        if (customerEmail) {
          const tpl = paymentConfirmationTemplate({
            orderId: resolvedOrderNumber,
            customerName: payment?.notes?.customer_name || 'Customer',
            totalInr: amountInr,
          })
          await sendTransactionalEmail({
            to: customerEmail,
            from: EMAIL_SENDERS.payment,
            ...tpl,
            idempotencyKey: `pay_conf_${resolvedOrderNumber}`,
          })
        }
      }

      // Non-blocking WhatsApp Payment Confirmation
      if (customerContact) {
        try {
          const { WhatsAppAutomationEngine } = await import('@/lib/whatsapp/automations')
          WhatsAppAutomationEngine.handlePaymentConfirmation({
            orderId: resolvedOrderNumber || razorpayOrderId,
            paymentId: razorpayPaymentId,
            gateway: 'razorpay',
            amount: amountPaise / 100,
            customerPhone: customerContact,
            customerName,
          }).catch((waErr) => {
            console.warn('[Razorpay Webhook] WhatsApp confirmation error:', waErr?.message)
          })
        } catch (waErr: any) {
          console.warn('[Razorpay Webhook] WhatsApp engine notice:', waErr?.message)
        }
      }
    } else if (event === 'payment_link.paid') {
      const pl = payload.payload?.payment_link?.entity
      const payment = payload.payload?.payment?.entity
      const orderNumber = pl?.reference_id || pl?.notes?.order_number || ''
      const razorpayPaymentId = payment?.id || ''
      const amountInr =
        typeof pl?.amount_paid === 'number'
          ? Math.round(pl.amount_paid / 100)
          : typeof payment?.amount === 'number'
          ? Math.round(payment.amount / 100)
          : 0
      const customerContact = pl?.customer?.contact || payment?.contact || ''

      if (orderNumber) {
        const { getSupabaseAdmin } = await import('@/lib/supabase')
        const supabase = getSupabaseAdmin()
        if (supabase) {
          await supabase
            .from('store_orders')
            .update({
              payment_status: 'paid',
              order_status: 'confirmed',
              ...(razorpayPaymentId ? { razorpay_payment_id: razorpayPaymentId } : {}),
              updated_at: new Date().toISOString(),
            })
            .eq('order_number', orderNumber)
        }
      }

      if (customerContact && orderNumber) {
        try {
          const { getWhatsAppProvider } = await import('@/lib/whatsapp/provider')
          const { suppressPendingFollowUps, scheduleRetentionFollowUps } = await import('@/lib/whatsapp/retention-engine')
          const provider = getWhatsAppProvider()
          const toPhone = customerContact.startsWith('+') ? customerContact : `+91${customerContact.replace(/\D/g, '').slice(-10)}`
          await suppressPendingFollowUps(toPhone, 'paid')
          await scheduleRetentionFollowUps({
            phone: toPhone,
            intent: 'repeat_customer',
            language: 'en',
            stages: ['7d', '15d', '25d', '30d'],
            interactionId: orderNumber,
          })
          await provider.sendTextMessage({
            to: toPhone,
            text:
              `Payment received ✅ Order #${orderNumber} (₹${amountInr.toLocaleString('en-IN')}) confirmed!\n\n` +
              `Delivery ke liye bas yeh bhejein (WhatsApp number auto-saved hai) 👇\n` +
              `Full Name:\n` +
              `Full Delivery Address + PIN:\n` +
              `Alternate Phone (optional):`,
          })
        } catch (waErr: any) {
          console.warn('[Razorpay Webhook] payment_link.paid WhatsApp confirmation error:', waErr?.message)
        }
      }
    } else if (event === 'payment.failed') {
      const payment = payload.payload?.payment?.entity
      const razorpayOrderId = payment?.order_id || ''
      const customerContact = payment?.contact || ''
      const customerName = payment?.notes?.customer_name || 'there'
      const amountPaise = typeof payment?.amount === 'number' ? payment.amount : 0

      if (customerContact) {
        let recoveryUrl = 'https://nutytales.com/checkout?ref=wa_payment_failed'
        const rzpKeyId = process.env.RAZORPAY_KEY_ID ?? ''
        const rzpKeySecret = process.env.RAZORPAY_KEY_SECRET ?? ''

        if (rzpKeyId && rzpKeySecret && amountPaise > 0) {
          try {
            const auth = Buffer.from(`${rzpKeyId}:${rzpKeySecret}`).toString('base64')
            const cleanPhone = customerContact.replace(/\D/g, '').slice(-10)
            const linkRes = await fetch('https://api.razorpay.com/v1/payment_links', {
              method: 'POST',
              headers: {
                Authorization: `Basic ${auth}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                amount: amountPaise,
                currency: 'INR',
                accept_partial: false,
                description: `Nuty Tales Order ${razorpayOrderId ? `#${razorpayOrderId}` : ''}`,
                customer: {
                  name: customerName,
                  email: payment?.email || 'care@nutytales.com',
                  contact: cleanPhone ? `+91${cleanPhone}` : undefined,
                },
                notify: { sms: false, email: false },
                reminder_enable: false,
                notes: { orderId: razorpayOrderId, recovery: 'whatsapp_payment_failed' },
                callback_url: `https://nutytales.com/checkout?payment=success&orderId=${encodeURIComponent(razorpayOrderId)}`,
                callback_method: 'get',
              }),
            })
            const linkData = await linkRes.json()
            if (linkRes.ok && linkData?.short_url) {
              recoveryUrl = linkData.short_url
            }
          } catch (linkErr: any) {
            console.warn('[Razorpay Webhook] Payment link generation failed:', linkErr?.message)
          }
        }

        try {
          const { WhatsAppAutomationEngine } = await import('@/lib/whatsapp/automations')
          await WhatsAppAutomationEngine.handleAbandonedCartRecovery({
            cartSessionId: payment?.id || razorpayOrderId || `failed_${Date.now()}`,
            customerPhone: customerContact,
            customerName,
            abandonedItemNames: ['your NutyTales order'],
            cartTotal: Math.round(amountPaise / 100),
            checkoutUrl: recoveryUrl,
          })
        } catch (waErr: any) {
          console.warn('[Razorpay Webhook] Failed-payment WhatsApp recovery error:', waErr?.message)
        }
      }
    }

    // ── Complete durable idempotency record ──────────────────────────────────
    await completeIdempotency(`webhook_${eventId}`, { status: 'ok', eventId })

    return NextResponse.json({ status: 'ok', eventId })
  } catch (err: any) {
    console.error('[Razorpay Webhook] Error processing webhook:', err?.message || err)
    if (activeEventId) {
      await failIdempotency(`webhook_${activeEventId}`, err?.message || 'Webhook processing error')
    }
    return NextResponse.json({ error: 'Internal server error processing webhook' }, { status: 500 })
  }
}
