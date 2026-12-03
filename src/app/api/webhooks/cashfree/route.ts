// ─── Nuty Tales — Cashfree Webhook Handler ───────────────────────────────────
// POST /api/webhooks/cashfree
import { sendMetaCapiPurchase } from '@/lib/meta-capi'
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

    const payload = JSON.parse(rawBody)
    const eventType: string = payload?.type || ''
    const data = payload?.data || {}
    const cfOrderId: string = data?.order?.order_id || ''
    const cfPaymentId: string = data?.payment?.cf_payment_id
      ? String(data.payment.cf_payment_id)
      : ''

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
    const { data: snapRow } = await supabase
      .from('payment_idempotency')
      .select('response_payload')
      .eq('idempotency_key', `order_snapshot_cf_${cfOrderId}`)
      .maybeSingle()

    const snapshot = snapRow?.response_payload
    const orderNumber: string =
      snapshot?.orderNumber || cfOrderId.replace(/_R\d+$/, '')

    if (eventType === 'PAYMENT_SUCCESS_WEBHOOK') {
      const cfAmount = Number(data?.payment?.payment_amount || data?.order?.order_amount || 0)
      if (orderNumber) {
        await sendMetaCapiPurchase({ orderId: orderNumber, valueInr: cfAmount })
      }
      // Server-side verification with Cashfree before marking paid
      const cfOrder = await cashfreeFetch<{
        order_status: string
        order_amount: number
        order_currency: string
      }>(`/orders/${encodeURIComponent(cfOrderId)}`)

      if (cfOrder.order_status !== 'PAID') {
        await failIdempotency(lockKey, `Order not PAID: ${cfOrder.order_status}`)
        return NextResponse.json({ success: true, ignored: true })
      }

      const { data: existingOrder } = await supabase
        .from('store_orders')
        .select('id, payment_status')
        .eq('order_number', orderNumber)
        .maybeSingle()

      if (existingOrder) {
        if (existingOrder.payment_status !== 'paid' && existingOrder.payment_status !== 'refunded') {
          await supabase
            .from('store_orders')
            .update({
              payment_method: 'cashfree',
              payment_status: 'paid',
              order_status: 'confirmed',
              cashfree_order_id: cfOrderId,
              cashfree_payment_id: cfPaymentId || null,
              confirmed_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingOrder.id)
        }
      } else if (snapshot) {
        const customer = snapshot.customer || {}
        const items: any[] = snapshot.items || []
        const pricing = snapshot.pricingSnapshot || {}

        const { data: insertedOrder } = await supabase
          .from('store_orders')
          .insert({
            order_number: orderNumber,
            customer_name: customer.fullName || customer.name || 'Customer',
            customer_email: customer.email || '',
            customer_phone: customer.phone || '',
            shipping_address: customer,
            subtotal: pricing.subtotalInr ?? snapshot.amountInr,
            discount_amount: pricing.discountInr ?? 0,
            shipping_amount: pricing.shippingInr ?? 0,
            tax_amount: 0,
            total_amount: snapshot.amountInr,
            currency: snapshot.currency || 'INR',
            payment_method: 'cashfree',
            payment_status: 'paid',
            order_status: 'confirmed',
            fulfillment_status: 'unfulfilled',
            cashfree_order_id: cfOrderId,
            cashfree_payment_id: cfPaymentId || null,
            confirmed_at: new Date().toISOString(),
          })
          .select('id')
          .single()

        if (insertedOrder && items.length > 0) {
          const orderItemsRows = items.map((item) => ({
            order_id: insertedOrder.id,
            product_id: item.productId || item.slug || 'unknown',
            product_name: item.name || 'Product',
            product_variant: item.sizeLabel || item.variant || '',
            quantity: Number(item.quantity || 1),
            unit_price: Number(item.unitPrice ?? item.price ?? 0),
            total_price: Number(
              item.totalPrice ?? (item.unitPrice ?? item.price ?? 0) * (item.quantity || 1)
            ),
          }))
          await supabase.from('store_order_items').insert(orderItemsRows)
        }
      }
    } else if (
      eventType === 'PAYMENT_FAILED_WEBHOOK' ||
      eventType === 'PAYMENT_USER_DROPPED_WEBHOOK'
    ) {
      // Never downgrade an already-paid order
      const { data: existingOrder } = await supabase
        .from('store_orders')
        .select('id, payment_status')
        .eq('order_number', orderNumber)
        .maybeSingle()

      if (existingOrder && existingOrder.payment_status !== 'paid') {
        await supabase
          .from('store_orders')
          .update({
            payment_status: 'failed',
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingOrder.id)
      }
    } else if (eventType === 'REFUND_STATUS_WEBHOOK') {
      const refundStatus = data?.refund?.refund_status
      if (refundStatus === 'SUCCESS') {
        await supabase
          .from('store_orders')
          .update({
            payment_status: 'refunded',
            updated_at: new Date().toISOString(),
          })
          .eq('order_number', orderNumber)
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
