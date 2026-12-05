// ─── Nuty Tales — Cashfree Order Creation ────────────────────────────────────
// POST /api/cashfree/create-order
//
// Creates a Cashfree PG order server-side with durable persistent idempotency
// and single-order retry support (reuses pending store_orders on retry).

import { NextResponse } from 'next/server'
import {
  acquireIdempotencyLock,
  completeIdempotency,
  failIdempotency,
} from '@/lib/payments/idempotency'
import { calculateAuthoritativeOrderTotal } from '@/lib/orders/pricing'
import { cashfreeFetch, getCashfreeConfig } from '@/lib/payments/cashfree'
import { getSupabaseAdmin } from '@/lib/supabase'

export async function POST(request: Request) {
  let activeIdempotencyKey: string | null = null

  try {
    const body = await request.json()
    const {
      items,
      couponCode,
      customer,
      currency = 'INR',
      existingOrderNumber,
      idempotencyKey,
    } = body

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Cart items are required.' },
        { status: 400 }
      )
    }

    let pricingSnapshot: ReturnType<typeof calculateAuthoritativeOrderTotal>
    try {
      pricingSnapshot = calculateAuthoritativeOrderTotal(items, couponCode)
    } catch (pricingErr: any) {
      return NextResponse.json(
        { success: false, error: pricingErr?.message || 'Invalid cart items or quantities.' },
        { status: 400 }
      )
    }

    const amountInr = pricingSnapshot.totalInr
    if (!amountInr || amountInr < 1) {
      return NextResponse.json(
        { success: false, error: 'Minimum order amount is ₹1.' },
        { status: 400 }
      )
    }

    const rawKey =
      idempotencyKey ||
      `cf_${existingOrderNumber || 'new'}_${Math.round(amountInr * 100)}_${Date.now()}`
    activeIdempotencyKey = `cashfree_order_${rawKey}`

    const lock = await acquireIdempotencyLock(activeIdempotencyKey, { ttlSeconds: 300 })
    if (!lock.acquired) {
      if (lock.state === 'COMPLETED' && lock.cachedResponse) {
        return NextResponse.json(lock.cachedResponse)
      }
      return NextResponse.json(
        { success: false, error: 'Payment session creation already in progress.' },
        { status: 409 }
      )
    }

    const supabase = getSupabaseAdmin()
    if (!supabase) {
      await failIdempotency(activeIdempotencyKey, 'Database unavailable')
      return NextResponse.json(
        { success: false, error: 'Database unavailable.' },
        { status: 503 }
      )
    }

    if (existingOrderNumber) {
      const { data: existingOrder, error: orderLookupErr } = await supabase
        .from('store_orders')
        .select('id, payment_status')
        .eq('order_number', existingOrderNumber)
        .maybeSingle()

      if (orderLookupErr) {
        await failIdempotency(activeIdempotencyKey, orderLookupErr.message)
        return NextResponse.json(
          { success: false, error: 'Failed to verify existing order.' },
          { status: 500 }
        )
      }

      if (
        existingOrder &&
        (existingOrder.payment_status === 'paid' || existingOrder.payment_status === 'refunded')
      ) {
        await failIdempotency(activeIdempotencyKey, 'Order already paid or refunded')
        return NextResponse.json(
          { success: false, error: 'Order is already paid or refunded.' },
          { status: 409 }
        )
      }
    }

    const orderNumber =
      existingOrderNumber ||
      `NT-ORD-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`

    // Cashfree order_id must be unique per payment attempt; use orderNumber + attempt suffix on retry
    const cfOrderId = existingOrderNumber
      ? `${orderNumber}_R${Date.now().toString().slice(-6)}`
      : orderNumber

    const origin = new URL(request.url).origin
    const customerPhone = (customer?.phone || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999'
    const customerEmail = customer?.email || 'customer@nutytales.com'
    const customerName = customer?.fullName || customer?.name || 'Customer'

    const cfOrder = await cashfreeFetch<{
      cf_order_id: string
      order_id: string
      payment_session_id: string
      order_status: string
      order_amount: number
      order_currency: string
    }>('/orders', {
      method: 'POST',
      body: {
        order_id: cfOrderId,
        order_amount: Number(amountInr.toFixed(2)),
        order_currency: currency,
        customer_details: {
          customer_id: `cust_${customerPhone}`,
          customer_name: customerName,
          customer_email: customerEmail,
          customer_phone: customerPhone,
        },
        order_meta: {
          return_url: `${origin}/checkout?cf_order_id={order_id}&order_number=${encodeURIComponent(orderNumber)}`,
          notify_url: `${origin}/api/webhooks/cashfree`,
        },
        order_note: `NutyTales Order ${orderNumber}`,
      },
    })

    // Persist snapshot for server-side verification & webhook reconciliation
    const { error: snapErr } = await supabase.from('payment_idempotency').upsert(
      {
        key: `order_snapshot_cf_${cfOrder.order_id}`,
        state: 'COMPLETED',
        response_data: {
          orderNumber,
          cfOrderId: cfOrder.order_id,
          amountInr,
          currency,
          pricingSnapshot,
          customer: customer || {},
          items: pricingSnapshot.normalizedItems,
        },
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
      { onConflict: 'key' }
    )

    if (snapErr) {
      await failIdempotency(activeIdempotencyKey, snapErr.message)
      return NextResponse.json(
        { success: false, error: 'Failed to persist order snapshot.' },
        { status: 500 }
      )
    }

    const { env } = getCashfreeConfig()
    const responsePayload = {
      success: true,
      orderNumber,
      cfOrderId: cfOrder.order_id,
      paymentSessionId: cfOrder.payment_session_id,
      environment: env,
      amountInr,
      currency,
    }

    await completeIdempotency(activeIdempotencyKey, responsePayload)
    return NextResponse.json(responsePayload)
  } catch (error: any) {
    if (activeIdempotencyKey) {
      await failIdempotency(activeIdempotencyKey, error?.message || 'Cashfree order creation failed')
    }
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to create Cashfree order.' },
      { status: 500 }
    )
  }
}
