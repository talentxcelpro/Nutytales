import type { getSupabaseAdmin } from '@/lib/supabase'

type SupabaseAdmin = NonNullable<ReturnType<typeof getSupabaseAdmin>>

export interface ReconcileRazorpayPaymentInput {
  razorpayOrderId: string
  razorpayPaymentId?: string | null
  internalOrderId?: string | null
  amountInr?: number | null
  customer?: {
    fullName?: string
    name?: string
    email?: string
    phone?: string
    address?: string
    city?: string
    state?: string
    pincode?: string
    isB2B?: boolean
    companyName?: string
    gstin?: string
  } | null
  items?: Array<{
    productId?: string
    id?: string
    sku?: string
    name?: string
    productName?: string
    image?: string
    sizeLabel?: string
    variant?: string
    quantity?: number
    unitPrice?: number
    price?: number
    totalPrice?: number
  }> | null
  source: 'razorpay_verify' | 'razorpay_webhook' | 'admin_reconcile'
  event?: string
  paymentMethodDetail?: string | null
  subtotal?: number | null
  discountAmount?: number | null
  shippingAmount?: number | null
  couponCode?: string | null
}

export interface ReconcileRazorpayPaymentResult {
  orderId: string
  orderNumber: string
  created: boolean
  alreadyPaid: boolean
}

const NON_DOWNGRADABLE_STATUSES = new Set([
  'confirmed',
  'processing',
  'packed',
  'ready_to_ship',
  'shipped',
  'delivered',
  'return_requested',
  'returned',
  'refunded',
])

function isEmptyShippingAddress(addr: unknown): boolean {
  if (!addr) return true
  if (typeof addr === 'string') return addr.replace(/[,\s]/g, '').length === 0
  if (typeof addr === 'object') {
    const obj = addr as Record<string, unknown>
    return !obj.address && !obj.city && !obj.pincode && !obj.fullName
  }
  return true
}

function buildShippingAddressJson(customer?: ReconcileRazorpayPaymentInput['customer']): Record<string, unknown> {
  if (!customer) return {}
  return {
    fullName: customer.fullName || customer.name || '',
    phone: customer.phone || '',
    email: customer.email || '',
    address: customer.address || '',
    city: customer.city || '',
    state: customer.state || '',
    pincode: customer.pincode || '',
    ...(customer.isB2B ? { isB2B: true, companyName: customer.companyName, gstin: customer.gstin } : {}),
  }
}

async function findExistingOrder(
  supabase: SupabaseAdmin,
  razorpayOrderId: string,
  internalOrderId?: string | null
) {
  const selectCols =
    'id, order_number, user_id, customer_name, customer_email, customer_phone, shipping_address, total_amount, payment_status, order_status, razorpay_order_id, razorpay_payment_id, confirmed_at'

  // 1. Exact match by linked razorpay_order_id
  if (razorpayOrderId) {
    const { data: byRzpId } = await supabase
      .from('store_orders')
      .select(selectCols)
      .eq('razorpay_order_id', razorpayOrderId)
      .maybeSingle()
    if (byRzpId) return byRzpId
  }

  // 2. Match pre-created NT-ORD-... order by order_number
  if (internalOrderId && internalOrderId !== razorpayOrderId) {
    const { data: byInternal } = await supabase
      .from('store_orders')
      .select(selectCols)
      .eq('order_number', internalOrderId)
      .maybeSingle()
    if (byInternal) return byInternal
  }

  // 3. Legacy fallback if an earlier webhook/verify stored order_number = razorpay_order_id
  if (razorpayOrderId) {
    const { data: byRzpAsNumber } = await supabase
      .from('store_orders')
      .select(selectCols)
      .eq('order_number', razorpayOrderId)
      .maybeSingle()
    if (byRzpAsNumber) return byRzpAsNumber
  }

  return null
}

async function backfillItemsIfMissing(
  supabase: SupabaseAdmin,
  orderId: string,
  items?: ReconcileRazorpayPaymentInput['items']
) {
  if (!Array.isArray(items) || items.length === 0) return
  const { data: existingItems } = await supabase
    .from('store_order_items')
    .select('id')
    .eq('order_id', orderId)
    .limit(1)
  if (existingItems && existingItems.length > 0) return

  await supabase.from('store_order_items').insert(
    items.map((item) => {
      const qty = Number(item.quantity || 1)
      const unit = Number(item.unitPrice ?? item.price ?? 0)
      return {
        order_id: orderId,
        product_id: String(item.productId || item.id || 'unknown'),
        product_name: String(item.name || item.productName || 'Product'),
        product_sku: String(item.sku || ''),
        product_image: String(item.image || ''),
        product_variant: String(item.sizeLabel || item.variant || ''),
        quantity: qty,
        unit_price: unit,
        total_price: Number(item.totalPrice ?? unit * qty),
      }
    })
  )
}

async function recordPaidEventOnce(
  supabase: SupabaseAdmin,
  orderId: string,
  razorpayPaymentId?: string | null,
  source: string = 'razorpay'
) {
  const { data: existingEvent } = await supabase
    .from('order_tracking_events')
    .select('id')
    .eq('order_id', orderId)
    .eq('title', 'Payment Confirmed')
    .limit(1)
  if (existingEvent && existingEvent.length > 0) return

  await supabase.from('order_tracking_events').insert({
    order_id: orderId,
    status: 'confirmed',
    title: 'Payment Confirmed',
    description: razorpayPaymentId
      ? `Payment verified (${razorpayPaymentId}) and order confirmed for dispatch.`
      : 'Payment verified and order confirmed for dispatch.',
    source,
    is_customer_visible: true,
  })
}

async function recordPaidLeadOnce(
  supabase: SupabaseAdmin,
  params: {
    orderNumber: string
    razorpayOrderId: string
    razorpayPaymentId?: string | null
    amountInr: number
    customerName: string
    customerPhone: string
    customerEmail: string
    city: string
    source: string
    event?: string
    method?: string | null
  }
) {
  const token = params.razorpayPaymentId || params.razorpayOrderId
  if (token) {
    const { data: existingLead } = await supabase
      .from('leads')
      .select('id')
      .ilike('message', `%${token}%`)
      .limit(1)
    if (existingLead && existingLead.length > 0) return
  }

  await supabase.from('leads').insert({
    name: params.customerName,
    phone: params.customerPhone,
    email: params.customerEmail,
    city: params.city || 'PAN-India',
    business_name: params.source === 'razorpay_webhook' ? '[RAZORPAY-WEBHOOK-CAPTURED]' : '[PAID-ORDER]',
    source:
      params.source === 'razorpay_webhook'
        ? 'webhook.nutytales.com/razorpay'
        : 'nutytales.com/checkout/razorpay',
    message: `[VERIFIED PAYMENT] Order: ${params.orderNumber} | razorpay_order_id=${params.razorpayOrderId} | razorpay_payment_id=${params.razorpayPaymentId || 'n/a'} | Amount: ₹${params.amountInr}${params.event ? ` | Event: ${params.event}` : ''}`,
    metadata: {
      orderNumber: params.orderNumber,
      razorpayOrderId: params.razorpayOrderId,
      razorpayPaymentId: params.razorpayPaymentId || null,
      amountInr: params.amountInr,
      method: params.method || null,
      source: params.source,
      verified: true,
    },
  })
}

/**
 * Single idempotent path for persisting/updating a verified Razorpay payment.
 * Always matches the existing NT-ORD-... order (via razorpay_order_id or order_number)
 * instead of inserting a duplicate row keyed by razorpay_order_id.
 */
export async function reconcileVerifiedRazorpayPayment(
  supabase: SupabaseAdmin,
  input: ReconcileRazorpayPaymentInput
): Promise<ReconcileRazorpayPaymentResult> {
  const now = new Date().toISOString()
  const razorpayOrderId = String(input.razorpayOrderId || '').trim()
  const razorpayPaymentId = input.razorpayPaymentId ? String(input.razorpayPaymentId).trim() : null
  const internalOrderId = input.internalOrderId ? String(input.internalOrderId).trim() : null
  const customerName = input.customer?.fullName || input.customer?.name || 'Customer'
  const customerEmail = input.customer?.email || ''
  const customerPhone = input.customer?.phone || ''
  const city = input.customer?.city || ''
  const amountInr = Number(input.amountInr || 0)

  let existing = await findExistingOrder(supabase, razorpayOrderId, internalOrderId)
  let created = false
  let alreadyPaid = false

  if (existing) {
    alreadyPaid = existing.payment_status === 'paid'
    const updates: Record<string, unknown> = {
      payment_status: 'paid',
      razorpay_order_id: existing.razorpay_order_id || razorpayOrderId,
      updated_at: now,
    }
    if (razorpayPaymentId) {
      updates.razorpay_payment_id = razorpayPaymentId
    }
    if (!NON_DOWNGRADABLE_STATUSES.has(String(existing.order_status || '').toLowerCase())) {
      updates.order_status = 'confirmed'
    }
    if (!existing.confirmed_at) {
      updates.confirmed_at = now
    }
    if ((!existing.total_amount || Number(existing.total_amount) === 0) && amountInr > 0) {
      updates.total_amount = amountInr
    }
    if (!existing.customer_email && customerEmail) {
      updates.customer_email = customerEmail
    }
    if (!existing.customer_phone && customerPhone) {
      updates.customer_phone = customerPhone
    }
    if ((!existing.customer_name || existing.customer_name === 'Webhook Verified Buyer') && customerName !== 'Customer') {
      updates.customer_name = customerName
    }
    if (isEmptyShippingAddress(existing.shipping_address) && input.customer) {
      updates.shipping_address = buildShippingAddressJson(input.customer)
    }

    await supabase.from('store_orders').update(updates).eq('id', existing.id)
    await backfillItemsIfMissing(supabase, existing.id, input.items)
  } else {
    const orderNumberToInsert = internalOrderId || razorpayOrderId
    const { data: inserted, error: insertErr } = await supabase
      .from('store_orders')
      .insert({
        order_number: orderNumberToInsert,
        customer_name: customerName,
        customer_email: customerEmail,
        customer_phone: customerPhone,
        shipping_address: buildShippingAddressJson(input.customer),
        subtotal: Number(input.subtotal ?? amountInr),
        discount_amount: Number(input.discountAmount ?? 0),
        shipping_amount: Number(input.shippingAmount ?? 0),
        tax_amount: 0,
        total_amount: amountInr,
        currency: 'INR',
        payment_method: 'razorpay_online',
        payment_status: 'paid',
        order_status: 'confirmed',
        fulfillment_status: 'unfulfilled',
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        coupon_code: input.couponCode || null,
        confirmed_at: now,
      })
      .select(
        'id, order_number, user_id, customer_name, customer_email, customer_phone, shipping_address, total_amount, payment_status, order_status, razorpay_order_id, razorpay_payment_id, confirmed_at'
      )
      .single()

    if (insertErr) {
      // Handle concurrent insert race (23505 unique order_number violation)
      existing = await findExistingOrder(supabase, razorpayOrderId, internalOrderId)
      if (!existing) throw insertErr
      alreadyPaid = existing.payment_status === 'paid'
      await supabase
        .from('store_orders')
        .update({
          payment_status: 'paid',
          razorpay_order_id: existing.razorpay_order_id || razorpayOrderId,
          ...(razorpayPaymentId ? { razorpay_payment_id: razorpayPaymentId } : {}),
          updated_at: now,
        })
        .eq('id', existing.id)
      await backfillItemsIfMissing(supabase, existing.id, input.items)
    } else {
      existing = inserted
      created = true
      await backfillItemsIfMissing(supabase, existing.id, input.items)
    }
  }

  await recordPaidEventOnce(supabase, existing.id, razorpayPaymentId, input.source)

  if (!alreadyPaid) {
    await supabase.from('order_audit_logs').insert({
      order_id: existing.id,
      actor_id: input.source,
      action: created ? 'order_created_verified_payment' : 'payment_verified_updated',
      new_value: {
        order_number: existing.order_number,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        total_amount: amountInr || Number(existing.total_amount || 0),
      },
    })
  }

  try {
    await recordPaidLeadOnce(supabase, {
      orderNumber: existing.order_number,
      razorpayOrderId,
      razorpayPaymentId,
      amountInr: amountInr || Number(existing.total_amount || 0),
      customerName: existing.customer_name || customerName,
      customerPhone: existing.customer_phone || customerPhone,
      customerEmail: existing.customer_email || customerEmail,
      city,
      source: input.source,
      event: input.event,
      method: input.paymentMethodDetail,
    })
  } catch (leadErr: any) {
    console.warn('[Razorpay Sync] Non-blocking lead log warning:', leadErr?.message)
  }

  return {
    orderId: String(existing.id),
    orderNumber: String(existing.order_number),
    created,
    alreadyPaid,
  }
}

/**
 * Deduplicates legacy admin order pairs where an unpaid #NT-ORD-... row and a
 * webhook-created #order_... row exist for the exact same customer payment.
 */
export function deduplicateAdminOrders<
  T extends {
    id?: string
    orderId: string
    paymentId?: string
    razorpayOrderId?: string
    createdAt: string
    total: number
    status?: string
    paymentMethod?: string
    customer?: { fullName?: string; phone?: string; email?: string; address?: string; city?: string; pincode?: string }
    items?: Array<any>
    shipment?: any
  }
>(orders: T[]): T[] {
  const result: T[] = []
  const consumed = new Set<number>()

  const isLegacyRzpOrder = (o: T) =>
    o.orderId.startsWith('order_') &&
    (!o.items || o.items.length === 0) &&
    (!o.customer?.address || o.customer.address.replace(/[,\s]/g, '').length === 0)

  const sameIdentity = (a: T, b: T) => {
    const emailA = (a.customer?.email || '').trim().toLowerCase()
    const emailB = (b.customer?.email || '').trim().toLowerCase()
    if (emailA && emailB && emailA === emailB) return true
    const phoneA = (a.customer?.phone || '').replace(/\D/g, '').slice(-10)
    const phoneB = (b.customer?.phone || '').replace(/\D/g, '').slice(-10)
    return phoneA.length === 10 && phoneA === phoneB
  }

  // First pass: merge any orphan paid #order_... row into its matching #NT-ORD-... row
  const mergedByIndex = new Map<number, T>()
  for (let i = 0; i < orders.length; i++) {
    const o = orders[i]
    if (!isLegacyRzpOrder(o)) continue

    const matchIdx = orders.findIndex((cand, j) => {
      if (j === i || consumed.has(j) || cand.orderId.startsWith('order_')) return false
      if (cand.razorpayOrderId && cand.razorpayOrderId === o.orderId) return true
      if (Number(cand.total) !== Number(o.total)) return false
      if (!sameIdentity(cand, o)) return false
      const diffMs = Math.abs(new Date(o.createdAt).getTime() - new Date(cand.createdAt).getTime())
      return !Number.isNaN(diffMs) && diffMs <= 30 * 60 * 1000
    })

    if (matchIdx >= 0) {
      const target = mergedByIndex.get(matchIdx) || orders[matchIdx]
      mergedByIndex.set(matchIdx, {
        ...target,
        paymentId: target.paymentId || o.paymentId || 'paid',
        razorpayOrderId: target.razorpayOrderId || o.orderId,
        status:
          target.status === 'Pending' || !target.status ? o.status || 'Confirmed' : target.status,
        shipment: target.shipment || o.shipment,
      })
      consumed.add(i)
    }
  }

  const seenOrderIds = new Set<string>()
  const seenRzpOrderIds = new Set<string>()
  for (let i = 0; i < orders.length; i++) {
    if (consumed.has(i)) continue
    const item = mergedByIndex.get(i) || orders[i]
    if (!item.orderId || seenOrderIds.has(item.orderId)) continue
    if (item.razorpayOrderId && seenRzpOrderIds.has(item.razorpayOrderId)) continue
    seenOrderIds.add(item.orderId)
    if (item.razorpayOrderId) seenRzpOrderIds.add(item.razorpayOrderId)
    result.push(item)
  }

  return result
}
