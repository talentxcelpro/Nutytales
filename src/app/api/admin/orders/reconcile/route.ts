import { NextResponse } from 'next/server'
import { verifyAdminApiAuthorization } from '@/lib/auth/jwt-verifier'
import { getSupabaseAdmin } from '@/lib/supabase'
import { reconcileVerifiedRazorpayPayment } from '@/lib/orders/razorpay-sync'

export async function POST(request: Request) {
  const auth = await verifyAdminApiAuthorization(request)
  if (!auth.authorized) {
    return auth.errorResponse
  }

  const supabase = getSupabaseAdmin()
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 })
  }

  const body = await request.json()
  const razorpayOrderId = String(body?.razorpayOrderId || '').trim()
  const razorpayPaymentId = String(body?.razorpayPaymentId || '').trim()

  if (!razorpayOrderId || !razorpayPaymentId) {
    return NextResponse.json(
      { success: false, error: 'razorpayOrderId and razorpayPaymentId are required.' },
      { status: 400 }
    )
  }

  const keyId = process.env.RAZORPAY_KEY_ID ?? ''
  const keySecret = process.env.RAZORPAY_KEY_SECRET ?? ''
  if (!keyId || !keySecret) {
    return NextResponse.json({ success: false, error: 'Razorpay credentials not configured.' }, { status: 500 })
  }

  // Verify payment directly with Razorpay API (never trust client-supplied amount/status)
  const creds = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
  const rzpRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
    headers: { Authorization: `Basic ${creds}` },
  })
  if (!rzpRes.ok) {
    return NextResponse.json({ success: false, error: 'Failed to verify payment with Razorpay.' }, { status: 502 })
  }
  const rzpPayment = await rzpRes.json()
  if (rzpPayment.status !== 'captured' || rzpPayment.order_id !== razorpayOrderId || rzpPayment.currency !== 'INR') {
    return NextResponse.json(
      { success: false, error: 'Razorpay payment is not captured or does not match order/currency.' },
      { status: 400 }
    )
  }
  const verifiedAmountInr = Math.round(Number(rzpPayment.amount || 0) / 100)

  const reconciled = await reconcileVerifiedRazorpayPayment(supabase, {
    razorpayOrderId,
    razorpayPaymentId,
    internalOrderId:
      rzpPayment?.notes?.internal_order_id || rzpPayment?.notes?.referenceId || null,
    amountInr: verifiedAmountInr,
    customer: {
      fullName: String(body?.customerName || rzpPayment?.notes?.customer_name || 'Reconciled Customer'),
      email: String(body?.customerEmail || rzpPayment?.email || ''),
      phone: String(body?.customerPhone || rzpPayment?.contact || ''),
      address: String(body?.shippingAddress || ''),
      city: String(body?.city || ''),
      state: String(body?.state || ''),
      pincode: String(body?.pincode || ''),
    },
    source: 'admin_reconcile',
  })

  return NextResponse.json({
    success: true,
    alreadyExists: !reconciled.created,
    order: { id: reconciled.orderId, order_number: reconciled.orderNumber },
    reconciledBy: auth.payload.email,
  })
}
