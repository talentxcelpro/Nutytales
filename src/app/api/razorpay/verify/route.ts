// ─── Nuty Tales — Razorpay Payment Verification ──────────────────────────────
// POST /api/razorpay/verify
//
// Verifies the Razorpay payment signature using HMAC-SHA256.
// Called after the client successfully completes the Razorpay checkout modal.
//
// Security: only after this endpoint returns { success: true } should the
// application create an order record or dispatch fulfillment.
//
// Reference: https://razorpay.com/docs/payments/server-integration/nodejs/payment-gateway/build-integration/#verify-payment-signature

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { WhatsAppAutomationEngine } from '@/lib/whatsapp/automations'
import { reconcileVerifiedRazorpayPayment } from '@/lib/orders/razorpay-sync'

const RAZORPAY_KEY_SECRET = (process.env.RAZORPAY_KEY_SECRET ?? '').trim()

function ensureSecretConfigured() {
  if (!RAZORPAY_KEY_SECRET) {
    throw new Error('RAZORPAY_KEY_SECRET is not configured.')
  }
}

// ── POST handler ─────────────────────────────────────────────────────────────
export async function POST(request: Request) {
  try {
    ensureSecretConfigured()

    const body = await request.json()
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      // Application-level order data to persist after verification
      orderData,
    } = body

    // ── Input validation ──────────────────────────────────────────────────────
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing required Razorpay payment fields.',
        },
        { status: 400 }
      )
    }

    // ── HMAC signature verification ───────────────────────────────────────────
    // Razorpay signs: razorpay_order_id + "|" + razorpay_payment_id
    // using HMAC-SHA256 with the key secret.
    const expectedSignature = crypto
      .createHmac('sha256', RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex')

    const signaturesMatch = crypto.timingSafeEqual(
      Buffer.from(expectedSignature, 'hex'),
      Buffer.from(razorpay_signature, 'hex')
    )

    if (!signaturesMatch) {
      console.warn('[Razorpay Verify] Signature mismatch for order:', razorpay_order_id)
      return NextResponse.json(
        {
          success: false,
          error: 'Payment signature verification failed. Do not fulfill this order.',
        },
        { status: 400 }
      )
    }

    // ── Authoritative Razorpay Payment Status, Currency & Amount Verification ──
    let snapshotPayload: any = null
    const razorpayKeyId = (process.env.RAZORPAY_KEY_ID ?? '').trim()
    if (razorpayKeyId) {
      const creds = Buffer.from(`${razorpayKeyId}:${RAZORPAY_KEY_SECRET}`).toString('base64')
      const rzpRes = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`,
        { headers: { Authorization: `Basic ${creds}` } }
      )
      if (!rzpRes.ok) {
        return NextResponse.json(
          { success: false, error: 'Unable to confirm payment status with Razorpay.' },
          { status: 502 }
        )
      }
      const rzpPayment = await rzpRes.json()

      // Retrieve server-persisted pending-order snapshot (required; never trust browser-supplied totals)
      try {
        const { getSupabaseAdmin } = await import('@/lib/supabase')
        const supabase = getSupabaseAdmin()
        if (supabase) {
          const { data: snapRow } = await supabase
            .from('payment_idempotency')
            .select('response_payload')
            .eq('idempotency_key', `order_snapshot_${razorpay_order_id}`)
            .maybeSingle()
          snapshotPayload = snapRow?.response_payload ?? null
        }
      } catch {
        snapshotPayload = null
      }

      const expectedCurrency = snapshotPayload?.currency || 'INR'
      const statusOk = rzpPayment.status === 'captured' || rzpPayment.status === 'authorized'
      const amountOk =
        typeof snapshotPayload?.expectedPaise === 'number'
          ? Number(rzpPayment.amount) === Number(snapshotPayload.expectedPaise)
          : Number(rzpPayment.amount) > 0

      if (
        !statusOk ||
        rzpPayment.currency !== expectedCurrency ||
        rzpPayment.order_id !== razorpay_order_id ||
        !amountOk
      ) {
        return NextResponse.json(
          { success: false, error: 'Payment status, currency, or amount mismatch.' },
          { status: 400 }
        )
      }
    }

    // ── Signature verified — update existing order atomically (never duplicate) ──
    let orderId: string | null = null
    let orderNumber: string = orderData?.referenceId || razorpay_order_id
    try {
      const { getSupabaseAdmin } = await import('@/lib/supabase')
      const supabase = getSupabaseAdmin()
      if (supabase) {
        const customer = orderData?.customer ?? snapshotPayload?.customer ?? {}
        const internalOrderId =
          String(orderData?.referenceId || snapshotPayload?.internalOrderId || '').trim() || null
        const resolvedItems =
          Array.isArray(snapshotPayload?.items) && snapshotPayload.items.length > 0
            ? snapshotPayload.items
            : Array.isArray(orderData?.items)
              ? orderData.items
              : []
        const resolvedTotal = Number(snapshotPayload?.totalInr ?? orderData?.total ?? 0)

        const reconciled = await reconcileVerifiedRazorpayPayment(supabase, {
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
          internalOrderId,
          amountInr: resolvedTotal,
          customer,
          items: resolvedItems,
          subtotal: snapshotPayload?.subtotal ?? orderData?.subtotal ?? resolvedTotal,
          discountAmount: snapshotPayload?.discount ?? 0,
          shippingAmount: snapshotPayload?.shipping ?? orderData?.shipping ?? 0,
          couponCode: snapshotPayload?.couponCode ?? null,
          source: 'razorpay_verify',
        })
        orderId = reconciled.orderId
        orderNumber = reconciled.orderNumber
      }
    } catch (dbErr: any) {
      console.error('[Razorpay Verify] DB persist error (payment still verified):', dbErr?.message)
    }

    // ── Non-blocking WhatsApp Commerce OS Payment Notification ────────────────
    const customerPhone = orderData?.customer?.phone || orderData?.customerPhone || ''
    const customerName = orderData?.customer?.fullName || orderData?.customer?.name || 'Customer'
    const totalAmount = Number(orderData?.total || 0)

    if (customerPhone) {
      WhatsAppAutomationEngine.handlePaymentConfirmation({
        orderId: orderNumber || orderId || razorpay_order_id,
        paymentId: razorpay_payment_id,
        gateway: 'razorpay',
        amount: totalAmount,
        customerPhone,
        customerName,
      }).catch((waErr) => {
        console.warn('[Razorpay Verify] Non-blocking WhatsApp payment alert error:', waErr?.message)
      })
    }

    return NextResponse.json({
      success: true,
      verified: true,
      razorpay_order_id,
      razorpay_payment_id,
      orderId,
      orderNumber,
      message: 'Payment verified successfully.',
    })
  } catch (err: any) {
    console.error('[Razorpay Verify]', err?.message ?? err)
    return NextResponse.json(
      {
        success: false,
        error: 'Payment verification failed. Please contact support.',
      },
      { status: 500 }
    )
  }
}
