// ─── Nuty Tales — Cashfree Webhook Handler ───────────────────────────────────
// POST /api/webhooks/cashfree
import { sendMetaCapiPurchase } from '@/lib/meta-capi'
import { sendTransactionalEmail } from '@/lib/email/emailService'
import { paymentConfirmationTemplate } from '@/lib/email/emailTemplates'
//
// Verifies raw-body HMAC-SHA256 signature, enforces idempotency,
// and never downgrades an already-paid order on delayed failure webhooks.

import { NextResponse } from 'next/server'
import {
  cashfreeFetch,
  verifyCashfreeWebhookSignature,
} from '@/lib/payments/cashfree'
import {
  acquireIdempotencyLock,
  completeIdempotency,
  failIdempotency,
} from '@/lib/payments/idempotency'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'cashfree-webhook',
  })
}

export async function POST(request: Request) {
  let lockKey: string | null = null

  try {
    const rawBody = await request.text()
    const signature = request.headers.get('x-webhook-signature')
    const timestamp = request.headers.get('x-webhook-timestamp')

    if (!verifyCashfreeWebhookSignature(rawBody, timestamp, signature)) {
      return NextResponse.json(
        { success: false, error: 'Invalid webhook signature.' },
        { status: 401 }
      )
    }

    let payload: any
    try {
      payload = JSON.parse(rawBody)
    } catch {
      return NextResponse.json(
        { success: false, error: 'Malformed JSON payload.' },
        { status: 400 }
      )
    }

    const eventType: string = payload?.type || ''
    const data = payload?.data || {}
    const cfOrderId: string = data?.order?.order_id || ''
    const cfPaymentId: string = data?.payment?.cf_payment_id
      ? String(data.payment.cf_payment_id)
      : ''

    // Signed Cashfree dashboard test-event ping (no order_id)
    if (
      !cfOrderId &&
      (eventType === 'WEBHOOK_TEST' || eventType === 'TEST' || payload?.test === true)
    ) {
      return NextResponse.json({ success: true, test: true })
    }

    if (!eventType || !cfOrderId) {
      return NextResponse.json(
        { success: false, error: 'Missing event type or order_id.' },
        { status: 400 }
      )
    }

    lockKey = `cashfree_wh_${eventType}_${cfOrderId}_${cfPaymentId || 'none'}`
    const lock = await acquireIdempotencyLock(lockKey, {
      ttlSeconds: 300,
      eventId: `${eventType}:${cfOrderId}:${cfPaymentId}`,
    })
    if (!lock.acquired) {
      return NextResponse.json({ success: true, deduplicated: true })
    }

    const supabase = getSupabaseAdmin()
    if (!supabase) {
      await failIdempotency(lockKey, 'Supabase unavailable')
      return NextResponse.json(
        { success: false, error: 'Database unavailable.' },
        { status: 503 }
      )
    }

    // Resolve internal order_number from snapshot (fallback to cfOrderId base)
    const { data: snapRow, error: snapErr } = await supabase
      .from('payment_idempotency')
      .select('response_data')
      .eq('key', `order_snapshot_cf_${cfOrderId}`)
      .maybeSingle()

    if (snapErr) {
      await failIdempotency(lockKey, snapErr.message)
      return NextResponse.json(
        { success: false, error: 'Failed to load order snapshot.' },
        { status: 500 }
      )
    }

    const snapshot = snapRow?.response_data
    const orderNumber: string =
      snapshot?.orderNumber || cfOrderId.replace(/_R\d+$/, '')

    if (eventType === 'PAYMENT_SUCCESS_WEBHOOK') {
      // 1. Server-side verification with Cashfree before marking paid
      const cfOrder = await cashfreeFetch<{
        order_status: string
        order_amount: number
        order_currency: string
      }>(`/orders/${encodeURIComponent(cfOrderId)}`)

      if (cfOrder.order_status !== 'PAID') {
        await failIdempotency(lockKey, `Order not PAID: ${cfOrder.order_status}`)
        return NextResponse.json({ success: true, ignored: true })
      }

      const cfPayments = await cashfreeFetch<
        Array<{
          cf_payment_id: string | number
          payment_status: string
          payment_amount: number
          payment_currency: string
        }>
      >(`/orders/${encodeURIComponent(cfOrderId)}/payments`)

      const successfulPayment = (cfPayments || []).find(
        (p) => p.payment_status === 'SUCCESS'
      )
      if (!successfulPayment) {
        await failIdempotency(lockKey, 'No SUCCESS payment found')
        return NextResponse.json({ success: true, ignored: true })
      }

      const resolvedPaymentId = cfPaymentId || String(successfulPayment.cf_payment_id)

      // 2. Verify amount & currency against stored snapshot
      if (snapshot) {
        const expectedAmount = Number(snapshot.amountInr)
        const expectedCurrency = snapshot.currency || 'INR'
        const paidOrderAmount = Number(cfOrder.order_amount)
        const paidTxnAmount = Number(successfulPayment.payment_amount)
        const paidTxnCurrency = successfulPayment.payment_currency || cfOrder.order_currency

        if (
          Math.abs(expectedAmount - paidOrderAmount) > 0.01 ||
          Math.abs(expectedAmount - paidTxnAmount) > 0.01 ||
          cfOrder.order_currency !== expectedCurrency ||
          paidTxnCurrency !== expectedCurrency
        ) {
          await failIdempotency(lockKey, 'Webhook amount or currency mismatch')
          return NextResponse.json(
            { success: false, error: 'Payment amount or currency mismatch.' },
            { status: 400 }
          )
        }
      }

      // 3. Atomic persistence via PostgreSQL RPC when snapshot is present
      if (snapshot) {
        const customer = snapshot.customer || {}
        const items: any[] = snapshot.items || []
        const { error: rpcErr } = await supabase.rpc('persist_verified_cashfree_order', {
          p_order_number: orderNumber,
          p_cf_order_id: cfOrderId,
          p_cf_payment_id: resolvedPaymentId,
          p_customer_name: customer.fullName || customer.name || 'Customer',
          p_customer_email: customer.email || '',
          p_customer_phone: customer.phone || '',
          p_shipping_address: customer.address || '',
          p_city: customer.city || '',
          p_state: customer.state || '',
          p_pincode: customer.pincode || '',
          p_total_amount: Number(snapshot.amountInr),
          p_currency: snapshot.currency || 'INR',
          p_items: items,
          p_actor: 'cashfree_webhook',
        })

        if (rpcErr) {
          await failIdempotency(lockKey, rpcErr.message)
          return NextResponse.json(
            { success: false, error: rpcErr.message },
            { status: 500 }
          )
        }
      } else {
        const { data: existingOrder, error: lookupErr } = await supabase
          .from('store_orders')
          .select('id, payment_status')
          .eq('order_number', orderNumber)
          .maybeSingle()

        if (lookupErr) {
          await failIdempotency(lockKey, lookupErr.message)
          return NextResponse.json(
            { success: false, error: lookupErr.message },
            { status: 500 }
          )
        }

        if (
          existingOrder &&
          existingOrder.payment_status !== 'paid' &&
          existingOrder.payment_status !== 'refunded'
        ) {
          const { error: updateErr } = await supabase
            .from('store_orders')
            .update({
              payment_method: 'cashfree',
              payment_status: 'paid',
              order_status: 'confirmed',
              cashfree_order_id: cfOrderId,
              cashfree_payment_id: resolvedPaymentId || null,
              confirmed_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingOrder.id)

          if (updateErr) {
            await failIdempotency(lockKey, updateErr.message)
            return NextResponse.json(
              { success: false, error: updateErr.message },
              { status: 500 }
            )
          }
        }
      }

      // 4. Only trigger conversion event after authoritative verification & persistence
      if (orderNumber) {
        await sendMetaCapiPurchase({
          orderId: orderNumber,
          valueInr: Number(cfOrder.order_amount),
        })
      }
    } else if (
      eventType === 'PAYMENT_FAILED_WEBHOOK' ||
      eventType === 'PAYMENT_USER_DROPPED_WEBHOOK'
    ) {
      // Never downgrade an already-paid or refunded order
      const { data: existingOrder, error: lookupErr } = await supabase
        .from('store_orders')
        .select('id, payment_status')
        .eq('order_number', orderNumber)
        .maybeSingle()

      if (lookupErr) {
        await failIdempotency(lockKey, lookupErr.message)
        return NextResponse.json(
          { success: false, error: lookupErr.message },
          { status: 500 }
        )
      }

      if (
        existingOrder &&
        existingOrder.payment_status !== 'paid' &&
        existingOrder.payment_status !== 'refunded'
      ) {
        const { error: updateErr } = await supabase
          .from('store_orders')
          .update({
            payment_status: 'failed',
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingOrder.id)

        if (updateErr) {
          await failIdempotency(lockKey, updateErr.message)
          return NextResponse.json(
            { success: false, error: updateErr.message },
            { status: 500 }
          )
        }
      }
    } else if (eventType === 'REFUND_STATUS_WEBHOOK') {
      const refundStatus = data?.refund?.refund_status
      if (refundStatus === 'SUCCESS') {
        const { error: refundErr } = await supabase
          .from('store_orders')
          .update({
            payment_status: 'refunded',
            updated_at: new Date().toISOString(),
          })
          .eq('order_number', orderNumber)

        if (refundErr) {
          await failIdempotency(lockKey, refundErr.message)
          return NextResponse.json(
            { success: false, error: refundErr.message },
            { status: 500 }
          )
        }
      }
    }

    await completeIdempotency(lockKey, { eventType, cfOrderId, processed: true })
    return NextResponse.json({ success: true })
  } catch (error: any) {
    if (lockKey) {
      await failIdempotency(lockKey, error?.message || 'Webhook processing error')
    }
    return NextResponse.json(
      { success: false, error: error?.message || 'Webhook handler error.' },
      { status: 500 }
    )
  }
}
