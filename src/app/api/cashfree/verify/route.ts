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
    if (!snapshot) {
      await failIdempotency(lockKey, 'Missing order snapshot')
      return NextResponse.json(
        { success: false, error: 'Order snapshot not found.' },
        { status: 404 }
      )
    }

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
      await failIdempotency(lockKey, 'Amount or currency mismatch')
      return NextResponse.json(
        { success: false, error: 'Payment amount or currency mismatch.' },
        { status: 400 }
      )
    }

    const orderNumber: string = snapshot.orderNumber
    const customer = snapshot.customer || {}
    const items: any[] = snapshot.items || []

    // 3. Atomic order + items + audit log persistence via PostgreSQL RPC
    const { error: rpcErr } = await supabase.rpc('persist_verified_cashfree_order', {
      p_order_number: orderNumber,
      p_cf_order_id: cfOrderId,
      p_cf_payment_id: cfPaymentId,
      p_customer_name: customer.fullName || customer.name || 'Customer',
      p_customer_email: customer.email || '',
      p_customer_phone: customer.phone || '',
      p_shipping_address: customer.address || '',
      p_city: customer.city || '',
      p_state: customer.state || '',
      p_pincode: customer.pincode || '',
      p_total_amount: expectedAmount,
      p_currency: expectedCurrency,
      p_items: items,
      p_actor: 'cashfree_verify',
    })

    if (rpcErr) {
      await failIdempotency(lockKey, rpcErr.message)
      return NextResponse.json(
        { success: false, error: rpcErr.message },
        { status: 500 }
      )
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
