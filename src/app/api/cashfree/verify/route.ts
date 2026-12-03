// ─── Nuty Tales — Cashfree Payment Verification ──────────────────────────────
// POST /api/cashfree/verify
//
// Verifies payment status, currency, and exact amount server-side with Cashfree
// before persisting or confirming the order in Supabase.

import { NextResponse } from 'next/server'
import { cashfreeFetch } from '@/lib/payments/cashfree'
import {
  acquireIdempotencyLock,
  completeIdempotency,
  failIdempotency,
} from '@/lib/payments/idempotency'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function POST(request: Request) {
  let lockKey: string | null = null

  try {
    const body = await request.json()
    const { cfOrderId } = body

    if (!cfOrderId || typeof cfOrderId !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Missing cfOrderId.' },
        { status: 400 }
      )
    }

    lockKey = `cashfree_verify_${cfOrderId}`
    const lock = await acquireIdempotencyLock(lockKey, { ttlSeconds: 120 })
    if (!lock.acquired) {
      if (lock.state === 'COMPLETED' && lock.cachedResponse) {
        return NextResponse.json(lock.cachedResponse)
      }
      return NextResponse.json(
        { success: false, error: 'Verification already in progress.' },
        { status: 409 }
      )
    }

    // 1. Fetch authoritative order & payments from Cashfree
    const cfOrder = await cashfreeFetch<{
      order_id: string
      cf_order_id: string
      order_status: string
      order_amount: number
      order_currency: string
    }>(`/orders/${encodeURIComponent(cfOrderId)}`)

    if (cfOrder.order_status !== 'PAID') {
      await failIdempotency(lockKey, `Order status is ${cfOrder.order_status}`)
      return NextResponse.json(
        {
          success: false,
          status: cfOrder.order_status,
          error: `Payment not completed (status: ${cfOrder.order_status}).`,
        },
        { status: 400 }
      )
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
      return NextResponse.json(
        { success: false, error: 'No successful payment record found for this order.' },
        { status: 400 }
      )
    }

    const cfPaymentId = String(successfulPayment.cf_payment_id)

    // 2. Validate against server-persisted snapshot
    const supabase = getSupabaseAdmin()
    if (!supabase) {
      await failIdempotency(lockKey, 'Supabase unavailable')
      return NextResponse.json(
        { success: false, error: 'Database unavailable.' },
        { status: 503 }
      )
    }

    const { data: snapRow } = await supabase
      .from('payment_idempotency')
      .select('response_payload')
      .eq('idempotency_key', `order_snapshot_cf_${cfOrderId}`)
      .maybeSingle()

    const snapshot = snapRow?.response_payload
    if (!snapshot) {
      await failIdempotency(lockKey, 'Missing order snapshot')
      return NextResponse.json(
        { success: false, error: 'Order snapshot not found.' },
        { status: 404 }
      )
    }

    const expectedAmount = Number(snapshot.amountInr)
    const paidAmount = Number(cfOrder.order_amount)
    if (
      Math.abs(expectedAmount - paidAmount) > 0.01 ||
      cfOrder.order_currency !== (snapshot.currency || 'INR')
    ) {
      await failIdempotency(lockKey, 'Amount or currency mismatch')
      return NextResponse.json(
        { success: false, error: 'Payment amount or currency mismatch.' },
        { status: 400 }
      )
    }

    const orderNumber: string = snapshot.orderNumber
    const customer = snapshot.customer || {}
    const items: any[] = snapshot.items || []
    const pricing = snapshot.pricingSnapshot || {}

    // 3. Single-order architecture: update existing store_orders or insert new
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
            cashfree_payment_id: cfPaymentId,
            confirmed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingOrder.id)
      }
    } else {
      const { data: insertedOrder, error: insertErr } = await supabase
        .from('store_orders')
        .insert({
          order_number: orderNumber,
          customer_name: customer.fullName || customer.name || 'Customer',
          customer_email: customer.email || '',
          customer_phone: customer.phone || '',
          shipping_address: customer,
          subtotal: pricing.subtotalInr ?? expectedAmount,
          discount_amount: pricing.discountInr ?? 0,
          shipping_amount: pricing.shippingInr ?? 0,
          tax_amount: 0,
          total_amount: expectedAmount,
          currency: snapshot.currency || 'INR',
          payment_method: 'cashfree',
          payment_status: 'paid',
          order_status: 'confirmed',
          fulfillment_status: 'unfulfilled',
          cashfree_order_id: cfOrderId,
          cashfree_payment_id: cfPaymentId,
          confirmed_at: new Date().toISOString(),
        })
        .select('id')
        .single()

      if (insertErr) {
        await failIdempotency(lockKey, insertErr.message)
        return NextResponse.json(
          { success: false, error: insertErr.message },
          { status: 500 }
        )
      }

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

    const result = {
      success: true,
      orderNumber,
      cfOrderId,
      cfPaymentId,
      amountInr: expectedAmount,
      currency: snapshot.currency || 'INR',
    }
    await completeIdempotency(lockKey, result)
    return NextResponse.json(result)
  } catch (error: any) {
    if (lockKey) {
      await failIdempotency(lockKey, error?.message || 'Verification failed')
    }
    return NextResponse.json(
      { success: false, error: error?.message || 'Cashfree verification failed.' },
      { status: 500 }
    )
  }
}
