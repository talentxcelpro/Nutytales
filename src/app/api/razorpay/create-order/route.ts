// ─── Nuty Tales — Razorpay Order Creation ────────────────────────────────────
// POST /api/razorpay/create-order
//
// Creates a Razorpay order server-side with durable persistent idempotency.
// All secrets remain server-side; only the public key is sent to the client.

import { NextResponse } from 'next/server'
import {
  acquireIdempotencyLock,
  completeIdempotency,
  failIdempotency,
} from '@/lib/payments/idempotency'
import { calculateAuthoritativeOrderTotal } from '@/lib/orders/pricing'

// ── Environment validation ────────────────────────────────────────────────────
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID ?? ''
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? ''

function ensureRazorpayConfigured() {
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    throw new Error('Razorpay keys are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.')
  }
}

// ── Razorpay REST helper ──────────────────────────────────────────────────────
async function createRazorpayOrder(params: {
  amount: number       // in paise (INR * 100)
  currency: string
  receipt: string
  notes?: Record<string, string>
}) {
  ensureRazorpayConfigured()

  const credentials = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64')

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  })

  if (!response.ok) {
    const errBody = await response.text()
    throw new Error(`Razorpay order creation failed (${response.status}): ${errBody}`)
  }

  return response.json() as Promise<{
    id: string
    entity: string
    amount: number
    amount_paid: number
    amount_due: number
    currency: string
    receipt: string
    status: string
    created_at: number
  }>
}

// ── POST handler ─────────────────────────────────────────────────────────────
export async function POST(request: Request) {
  let activeIdempotencyKey: string | null = null

  try {
    ensureRazorpayConfigured()

    const body = await request.json()
    const { items, couponCode, customer, currency = 'INR', receipt, notes, idempotencyKey, internalOrderId } = body
    const linkedInternalOrderId = String(internalOrderId || notes?.internal_order_id || '').trim() || null
    let amountInr = body.amountInr
    let pricingSnapshot: ReturnType<typeof calculateAuthoritativeOrderTotal> | null = null

    if (Array.isArray(items) && items.length > 0) {
      try {
        pricingSnapshot = calculateAuthoritativeOrderTotal(items, couponCode)
        const clientAmount = typeof body.amountInr === 'number' ? Math.round(body.amountInr) : 0
        // Honor valid bundle discounts (up to 10% below catalog total) so Razorpay matches cart total
        if (
          clientAmount > 0 &&
          clientAmount < pricingSnapshot.totalInr &&
          clientAmount >= Math.round(pricingSnapshot.totalInr * 0.85)
        ) {
          amountInr = clientAmount
        } else {
          amountInr = pricingSnapshot.totalInr
        }
      } catch (pricingErr: any) {
        return NextResponse.json(
          { success: false, error: pricingErr?.message || 'Invalid cart items or quantities.' },
          { status: 400 }
        )
      }
    }

    // ── Input validation ──────────────────────────────────────────────────────
    if (!amountInr || typeof amountInr !== 'number' || amountInr <= 0) {
      return NextResponse.json(
        { success: false, error: 'amountInr must be a positive number (INR, not paise).' },
        { status: 400 }
      )
    }

    if (amountInr < 1) {
      return NextResponse.json(
        { success: false, error: 'Minimum order amount is ₹1.' },
        { status: 400 }
      )
    }

    if (!receipt || typeof receipt !== 'string' || receipt.length > 40) {
      return NextResponse.json(
        { success: false, error: 'receipt is required and must be ≤ 40 characters.' },
        { status: 400 }
      )
    }

    // ── Durable Idempotency check ────────────────────────────────────────────
    if (idempotencyKey && typeof idempotencyKey === 'string') {
      try {
        activeIdempotencyKey = idempotencyKey
        const lock = await acquireIdempotencyLock(idempotencyKey, { ttlSeconds: 60 })

        if (!lock.acquired) {
          if (lock.state === 'COMPLETED' && lock.cachedResponse) {
            return NextResponse.json({
              ...lock.cachedResponse,
              idempotent: true,
            })
          }

          if (lock.state === 'PROCESSING') {
            return NextResponse.json(
              { success: false, error: 'Order creation in progress. Please do not submit duplicate requests.' },
              { status: 409 }
            )
          }
        }
      } catch (lockErr) {
        console.warn('[IdempotencyLock] Non-fatal check error:', lockErr)
      }
    }

    // ── Create Razorpay order ─────────────────────────────────────────────────
    const amountInPaise = Math.round(amountInr * 100)

    const razorpayOrder = await createRazorpayOrder({
      amount: amountInPaise,
      currency,
      receipt,
      notes: {
        ...(notes ?? {}),
        ...(linkedInternalOrderId ? { internal_order_id: linkedInternalOrderId } : {}),
      },
    })

    // Link razorpay_order_id onto the existing NT-ORD-... row AND persist pricing snapshot
    if (pricingSnapshot || linkedInternalOrderId) {
      const { getSupabaseAdmin } = await import('@/lib/supabase')
      const supabase = getSupabaseAdmin()
      if (!supabase && pricingSnapshot) {
        console.warn('[Razorpay CreateOrder] Supabase admin client unavailable; proceeding without snapshot persistence.')
      }
      if (supabase && linkedInternalOrderId) {
        await supabase
          .from('store_orders')
          .update({
            razorpay_order_id: razorpayOrder.id,
            updated_at: new Date().toISOString(),
          })
          .eq('order_number', linkedInternalOrderId)
      }
      if (supabase && pricingSnapshot) {
        const { error: snapError } = await supabase.from('payment_idempotency').upsert({
          idempotency_key: `order_snapshot_${razorpayOrder.id}`,
          status: 'PENDING',
          response_payload: {
            razorpayOrderId: razorpayOrder.id,
            internalOrderId: linkedInternalOrderId,
            expectedPaise: pricingSnapshot.totalPaise,
            currency: 'INR',
            subtotal: pricingSnapshot.subtotal,
            discount: pricingSnapshot.discount,
            shipping: pricingSnapshot.shipping,
            totalInr: pricingSnapshot.totalInr,
            couponCode: couponCode || null,
            items: pricingSnapshot.normalizedItems,
            customer: customer || null,
            createdAt: new Date().toISOString(),
          },
        })
        if (snapError) {
          // Non-blocking: store_orders already holds the authoritative NT-ORD-... order + items
          console.warn('[Razorpay CreateOrder] Snapshot write warning:', snapError.message)
        }
      }
    }

    const responsePayload = {
      success: true,
      orderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      keyId: RAZORPAY_KEY_ID,
    }

    // ── Complete durable idempotency record ──────────────────────────────────
    if (activeIdempotencyKey) {
      try {
        await completeIdempotency(activeIdempotencyKey, responsePayload)
      } catch (e) {
        // non-fatal
      }
    }

    return NextResponse.json(responsePayload)
  } catch (err: any) {
    console.error('[Razorpay CreateOrder]', err?.message ?? err)
    if (activeIdempotencyKey) {
      try {
        await failIdempotency(activeIdempotencyKey, err?.message || 'Server error')
      } catch (e) {
        // non-fatal
      }
    }

    const isConfigError = err?.message?.includes('keys are not configured')
    return NextResponse.json(
      {
        success: false,
        error: isConfigError
          ? 'Payment gateway not configured. Please contact support.'
          : 'Could not initiate payment. Please try again.',
      },
      { status: isConfigError ? 503 : 500 }
    )
  }
}
