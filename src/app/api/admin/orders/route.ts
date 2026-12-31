import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { verifyAdminToken } from '@/lib/auth/jwt-verifier'
import { getSupabaseAdmin } from '@/lib/supabase'
import { mapShipmentStatusToUiStage, resolveCourierTrackingUrl } from '@/lib/orders/courier-provider'

export async function GET(request: Request) {
  const cookieStore = await cookies()
  const token = cookieStore.get('nt_uid')?.value
  const authResult = await verifyAdminToken(token)

  if (!authResult.valid) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = getSupabaseAdmin()
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 })
  }

  const { searchParams } = new URL(request.url)
  const search = (searchParams.get('search') || '').trim()
  const status = (searchParams.get('status') || '').trim()
  const paymentStatus = (searchParams.get('paymentStatus') || '').trim()
  const page = Math.max(1, Number(searchParams.get('page') || 1))
  const pageSize = Math.min(1000, Math.max(1, Number(searchParams.get('pageSize') || 500)))

  let query = supabase
    .from('store_orders')
    .select(
      'id, order_number, customer_name, customer_email, customer_phone, shipping_address, total_amount, currency, payment_method, payment_status, order_status, fulfillment_status, razorpay_order_id, razorpay_payment_id, created_at',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1)

  if (status) query = query.eq('order_status', status)
  if (paymentStatus) query = query.eq('payment_status', paymentStatus)
  if (search) {
    query = query.or(
      `order_number.ilike.%${search}%,customer_name.ilike.%${search}%,customer_email.ilike.%${search}%,customer_phone.ilike.%${search}%`
    )
  }

  const { data: orders, count, error } = await query
  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }

  // Always include verified paid orders even when > pageSize pending/abandoned rows exist
  let allOrders = orders || []
  if (!paymentStatus && !status && !search) {
    const { data: paidOnly } = await supabase
      .from('store_orders')
      .select(
        'id, order_number, customer_name, customer_email, customer_phone, shipping_address, total_amount, currency, payment_method, payment_status, order_status, fulfillment_status, razorpay_order_id, razorpay_payment_id, created_at'
      )
      .or('payment_status.eq.paid,razorpay_payment_id.not.is.null')
      .order('created_at', { ascending: false })
      .limit(500)

    if (paidOnly && paidOnly.length > 0) {
      const seen = new Set(allOrders.map((o: any) => o.id))
      for (const po of paidOnly) {
        if (!seen.has(po.id)) {
          allOrders.push(po)
          seen.add(po.id)
        }
      }
      allOrders.sort(
        (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
    }
  }

  // Fetch order items, shipments & tracking events separately (avoids PostgREST foreign-key join issues)
  const orderIds = allOrders.map((o: any) => o.id).filter(Boolean)
  const itemsByOrderId: Record<string, any[]> = {}
  const shipmentsByOrderId: Record<string, any[]> = {}
  const eventsByOrderId: Record<string, any[]> = {}

  if (orderIds.length > 0) {
    const [{ data: itemsData }, { data: shipmentsData }, { data: eventsData }] = await Promise.all([
      supabase
        .from('store_order_items')
        .select('order_id, product_name, product_variant, quantity, unit_price, total_price')
        .in('order_id', orderIds),
      supabase
        .from('store_shipments')
        .select(
          'id, order_id, courier_name, courier_slug, tracking_number, tracking_url, shipment_status, shipping_method, estimated_delivery, shipped_at, delivered_at, created_at, updated_at'
        )
        .in('order_id', orderIds)
        .order('created_at', { ascending: true }),
      supabase
        .from('order_tracking_events')
        .select('order_id, shipment_id, status, title, description, event_timestamp')
        .in('order_id', orderIds)
        .order('event_timestamp', { ascending: true }),
    ])

    for (const item of itemsData || []) {
      if (!itemsByOrderId[item.order_id]) itemsByOrderId[item.order_id] = []
      itemsByOrderId[item.order_id].push({
        name: item.product_name,
        sizeLabel: item.product_variant,
        quantity: item.quantity,
        unitPrice: item.unit_price,
        totalPrice: item.total_price,
      })
    }

    for (const s of shipmentsData || []) {
      if (!shipmentsByOrderId[s.order_id]) shipmentsByOrderId[s.order_id] = []
      const resolvedUrl = resolveCourierTrackingUrl(s.courier_name, s.tracking_number, s.tracking_url)
      shipmentsByOrderId[s.order_id].push({
        ...s,
        tracking_url: resolvedUrl,
      })
    }

    for (const ev of eventsData || []) {
      if (!eventsByOrderId[ev.order_id]) eventsByOrderId[ev.order_id] = []
      eventsByOrderId[ev.order_id].push(ev)
    }
  }

  const ordersWithItems = allOrders.map((o: any) => {
    const orderShipments = shipmentsByOrderId[o.id] || []
    const latestShipment = orderShipments.length > 0 ? orderShipments[orderShipments.length - 1] : null
    const orderEvents = eventsByOrderId[o.id] || []

    const shipment = latestShipment
      ? {
          id: latestShipment.id,
          courier: latestShipment.courier_name,
          awb: latestShipment.tracking_number,
          trackingUrl: latestShipment.tracking_url || '',
          status: latestShipment.shipment_status,
          stage: mapShipmentStatusToUiStage(latestShipment.shipment_status),
          updatedAt: latestShipment.updated_at || latestShipment.shipped_at || latestShipment.created_at,
          history:
            orderEvents.length > 0
              ? orderEvents.map((ev: any) => ({
                  stage: mapShipmentStatusToUiStage(ev.status),
                  status: ev.status,
                  title: ev.title,
                  at: ev.event_timestamp,
                }))
              : [
                  {
                    stage: mapShipmentStatusToUiStage(latestShipment.shipment_status),
                    at: latestShipment.updated_at || latestShipment.created_at,
                  },
                ],
        }
      : undefined

    return {
      ...o,
      items: itemsByOrderId[o.id] || [],
      shipments: orderShipments,
      shipment,
    }
  })

  // Real database metrics
  const { data: allStats } = await supabase
    .from('store_orders')
    .select('order_status, payment_status, created_at')

  const now = new Date()
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()

  const rows = allStats || []
  const metrics = {
    totalOrders: rows.length,
    ordersToday: rows.filter((r) => r.created_at >= startOfDay).length,
    ordersThisMonth: rows.filter((r) => r.created_at >= startOfMonth).length,
    pendingPayment: rows.filter((r) => r.payment_status === 'pending').length,
    paid: rows.filter((r) => r.payment_status === 'paid').length,
    processing: rows.filter((r) => r.order_status === 'processing').length,
    readyToDispatch: rows.filter((r) => r.order_status === 'ready_to_ship').length,
    shipped: rows.filter((r) => r.order_status === 'shipped').length,
    delivered: rows.filter((r) => r.order_status === 'delivered').length,
    cancelled: rows.filter((r) => r.order_status === 'cancelled').length,
    returnRequests: rows.filter((r) => r.order_status === 'return_requested').length,
  }

  return NextResponse.json({
    success: true,
    orders: ordersWithItems,
    total: count || 0,
    page,
    pageSize,
    metrics,
  })
}
