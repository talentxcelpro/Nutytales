import { NextResponse } from 'next/server'
import { verifyAdminApiAuthorization } from '@/lib/auth/jwt-verifier'
import { getSupabaseAdmin } from '@/lib/supabase'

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

  const { data: existing } = await supabase
    .from('store_orders')
    .select('id, order_number')
    .eq('order_number', razorpayOrderId)
    .maybeSingle()

  if (existing) {
    return NextResponse.json({
      success: true,
      alreadyExists: true,
      order: existing,
    })
  }

  const { data: inserted, error } = await supabase
    .from('store_orders')
    .insert({
      order_number: razorpayOrderId,
      customer_name: String(body?.customerName || 'Reconciled Customer'),
      customer_email: String(body?.customerEmail || ''),
      customer_phone: String(body?.customerPhone || ''),
      shipping_address: String(body?.shippingAddress || ''),
      city: String(body?.city || ''),
      state: String(body?.state || ''),
      pincode: String(body?.pincode || ''),
      total_amount: verifiedAmountInr,
      currency: 'INR',
      payment_method: 'razorpay_online',
      payment_status: 'paid',
      order_status: 'confirmed',
      fulfillment_status: 'unfulfilled',
    })
    .select('id, order_number')
    .single()

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }

  await supabase.from('order_audit_logs').insert({
    order_id: inserted.id,
    actor_id: auth.payload.email || auth.payload.uid || 'admin',
    action: 'reconciled_orphaned_payment',
    details: { razorpayOrderId, razorpayPaymentId, verifiedAmountInr },
  })

  return NextResponse.json({
    success: true,
    alreadyExists: false,
    order: inserted,
    reconciledBy: auth.payload.email,
  })
}
