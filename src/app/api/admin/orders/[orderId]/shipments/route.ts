import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { verifyAdminToken } from '@/lib/auth/jwt-verifier'
import { getSupabaseAdmin } from '@/lib/supabase'
import {
  getShipmentProvider,
  isShadowfaxCourier,
  mapShipmentStatusToUiStage,
  mapUiStageToShipmentStatus,
  resolveCourierTrackingUrl,
} from '@/lib/orders/courier-provider'
import { syncShadowfaxShipment } from '@/lib/orders/shadowfax-sync'
import { recordOrderNotification } from '@/lib/orders/notifications'
import { WhatsAppAutomationEngine } from '@/lib/whatsapp/automations'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function findOrderByIdOrNumber(supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>, orderId: string) {
  const column = UUID_REGEX.test(orderId) ? 'id' : 'order_number'
  return supabase
    .from('store_orders')
    .select('id, order_number, user_id, customer_email, customer_phone, customer_name, order_status')
    .eq(column, orderId)
    .maybeSingle()
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const cookieStore = await cookies()
  const authResult = await verifyAdminToken(cookieStore.get('nt_uid')?.value)
  if (!authResult.valid) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  const { orderId } = await params
  const body = await request.json()
  const courierName = String(body?.courierName || '').trim()
  const trackingNumber = String(body?.trackingNumber || '').trim()
  const trackingUrl = String(body?.trackingUrl || '').trim()
  const shippingMethod = String(body?.shippingMethod || 'express_air')
  const estimatedDelivery = body?.estimatedDelivery || null
  const shippingNotes = body?.shippingNotes || null

  if (!courierName) {
    return NextResponse.json({ success: false, error: 'Courier name is required.' }, { status: 400 })
  }

  const supabase = getSupabaseAdmin()
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 })
  }

  const { data: order, error: orderErr } = await findOrderByIdOrNumber(supabase, orderId)

  if (orderErr || !order) {
    return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 })
  }

  const resolvedSlug = isShadowfaxCourier(courierName, body?.courierSlug)
    ? 'shadowfax'
    : String(body?.courierSlug || 'manual')
  const provider = getShipmentProvider(resolvedSlug)
  const providerRes = await provider.createShipment({
    orderId: order.id,
    orderNumber: order.order_number,
    courierName,
    trackingNumber,
    trackingUrl,
    shippingMethod,
    estimatedDelivery,
    shippingNotes,
  })

  if (!providerRes.success) {
    return NextResponse.json(
      { success: false, error: providerRes.error || 'Failed to create shipment' },
      { status: 500 }
    )
  }

  const finalTrackingNumber = (providerRes.trackingNumber || trackingNumber).trim()
  const finalTrackingUrl = resolveCourierTrackingUrl(
    courierName,
    finalTrackingNumber,
    providerRes.trackingUrl || trackingUrl
  )

  const { data: shipment, error: shipErr } = await supabase
    .from('store_shipments')
    .insert({
      order_id: order.id,
      courier_name: courierName,
      courier_slug: provider.slug,
      tracking_number: finalTrackingNumber,
      tracking_url: finalTrackingUrl,
      shipment_status: finalTrackingNumber ? 'picked_up' : 'label_created',
      shipping_method: shippingMethod,
      estimated_delivery: estimatedDelivery,
      shipped_at: finalTrackingNumber ? new Date().toISOString() : null,
      shipping_notes: shippingNotes,
      provider_reference: providerRes.providerReference || null,
    })
    .select('*')
    .single()

  if (shipErr) {
    return NextResponse.json({ success: false, error: shipErr.message }, { status: 500 })
  }

  const actorId = authResult.payload?.email || authResult.payload?.uid || 'admin'

  await Promise.all([
    supabase
      .from('store_orders')
      .update({
        order_status: 'shipped',
        fulfillment_status: 'fulfilled',
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id),
    supabase.from('order_tracking_events').insert({
      order_id: order.id,
      shipment_id: shipment.id,
      status: 'shipped',
      title: 'Order Shipped',
      description: `Dispatched via ${courierName}${trackingNumber ? ` (AWB: ${trackingNumber})` : ''}.`,
      source: 'admin',
      is_customer_visible: true,
    }),
    supabase.from('order_audit_logs').insert({
      order_id: order.id,
      actor_id: actorId,
      action: 'shipment_created',
      new_value: {
        courier_name: courierName,
        tracking_number: trackingNumber,
        shipment_id: shipment.id,
      },
    }),
  ])

  if (order.customer_email) {
    await recordOrderNotification({
      orderId: order.id,
      customerId: order.user_id,
      notificationType: 'order_shipped',
      channel: 'email',
      recipient: order.customer_email,
    })
  }

  if (order.customer_phone) {
    WhatsAppAutomationEngine.handleOrderDispatch({
      orderId: order.order_number || order.id,
      customerPhone: order.customer_phone,
      customerName: order.customer_name || 'Customer',
      carrierName: courierName,
      trackingNumber: finalTrackingNumber || 'Pending AWB',
      trackingUrl: finalTrackingUrl || undefined,
    }).catch((err: any) => {
      console.warn('[Shipments] Non-blocking WhatsApp dispatch alert error:', err?.message)
    })
  }

  let liveSync: Awaited<ReturnType<typeof syncShadowfaxShipment>> | null = null
  if (isShadowfaxCourier(courierName, provider.slug) && finalTrackingNumber) {
    try {
      liveSync = await syncShadowfaxShipment(supabase, shipment, { force: true })
    } catch (err: any) {
      console.warn('[Shipments] Non-blocking Shadowfax initial sync error:', err?.message)
    }
  }

  return NextResponse.json({ success: true, shipment, sync: liveSync })
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const cookieStore = await cookies()
  const authResult = await verifyAdminToken(cookieStore.get('nt_uid')?.value)
  if (!authResult.valid) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  const { orderId } = await params
  const body = await request.json()
  const supabase = getSupabaseAdmin()
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 })
  }

  const { data: order, error: orderErr } = await findOrderByIdOrNumber(supabase, orderId)
  if (orderErr || !order) {
    return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 })
  }

  let shipmentQuery = supabase
    .from('store_shipments')
    .select('*')
    .eq('order_id', order.id)

  if (body?.shipmentId && UUID_REGEX.test(String(body.shipmentId))) {
    shipmentQuery = shipmentQuery.eq('id', String(body.shipmentId))
  } else {
    shipmentQuery = shipmentQuery.order('created_at', { ascending: false }).limit(1)
  }

  const { data: existingShipment, error: shipFetchErr } = await shipmentQuery.maybeSingle()
  if (shipFetchErr || !existingShipment) {
    return NextResponse.json({ success: false, error: 'Shipment not found' }, { status: 404 })
  }

  if (body?.action === 'sync') {
    try {
      const sync = await syncShadowfaxShipment(supabase, existingShipment, { force: true })
      return NextResponse.json({ success: true, shipment: existingShipment, sync })
    } catch (err: any) {
      return NextResponse.json(
        { success: false, error: err?.message || 'Shadowfax live sync failed' },
        { status: 502 }
      )
    }
  }

  const now = new Date().toISOString()
  const nextCourier = body?.courierName ? String(body.courierName).trim() : existingShipment.courier_name
  const nextAwb =
    body?.trackingNumber !== undefined
      ? String(body.trackingNumber).trim()
      : existingShipment.tracking_number
  const nextUrl = resolveCourierTrackingUrl(
    nextCourier,
    nextAwb,
    body?.trackingUrl !== undefined ? String(body.trackingUrl).trim() : existingShipment.tracking_url
  )
  const nextStatus =
    body?.stage || body?.shipmentStatus
      ? mapUiStageToShipmentStatus(String(body.stage || body.shipmentStatus))
      : existingShipment.shipment_status

  const updates: Record<string, unknown> = {
    courier_name: nextCourier,
    tracking_number: nextAwb,
    tracking_url: nextUrl,
    shipment_status: nextStatus,
    updated_at: now,
  }
  if (nextStatus === 'delivered') updates.delivered_at = now
  if (nextAwb && !existingShipment.shipped_at) updates.shipped_at = now

  const { data: updatedShipment, error: updateErr } = await supabase
    .from('store_shipments')
    .update(updates)
    .eq('id', existingShipment.id)
    .select('*')
    .single()

  if (updateErr) {
    return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 })
  }

  const uiStage = mapShipmentStatusToUiStage(nextStatus)
  const actorId = authResult.payload?.email || authResult.payload?.uid || 'admin'
  const tasks: PromiseLike<unknown>[] = [
    supabase.from('order_tracking_events').insert({
      order_id: order.id,
      shipment_id: existingShipment.id,
      status: nextStatus,
      title: `Shipment ${uiStage}`,
      description: `${nextCourier}${nextAwb ? ` (AWB: ${nextAwb})` : ''} updated to ${uiStage}.`,
      source: 'admin',
      is_customer_visible: true,
    }),
    supabase.from('order_audit_logs').insert({
      order_id: order.id,
      actor_id: actorId,
      action: 'shipment_updated',
      old_value: {
        courier_name: existingShipment.courier_name,
        tracking_number: existingShipment.tracking_number,
        shipment_status: existingShipment.shipment_status,
      },
      new_value: {
        courier_name: nextCourier,
        tracking_number: nextAwb,
        shipment_status: nextStatus,
      },
    }),
  ]

  if (nextStatus === 'delivered') {
    tasks.push(
      supabase
        .from('store_orders')
        .update({
          order_status: 'delivered',
          fulfillment_status: 'delivered',
          delivered_at: now,
          updated_at: now,
        })
        .eq('id', order.id)
    )
  } else if (nextStatus === 'returned_to_sender') {
    tasks.push(
      supabase
        .from('store_orders')
        .update({ order_status: 'returned', updated_at: now })
        .eq('id', order.id)
    )
  }

  await Promise.all(tasks)

  let liveSync: Awaited<ReturnType<typeof syncShadowfaxShipment>> | null = null
  if (
    body?.trackingNumber !== undefined &&
    isShadowfaxCourier(nextCourier, updatedShipment.courier_slug) &&
    nextAwb
  ) {
    try {
      liveSync = await syncShadowfaxShipment(supabase, updatedShipment, { force: true })
    } catch (err: any) {
      console.warn('[Shipments] Non-blocking Shadowfax sync error after AWB edit:', err?.message)
    }
  }

  return NextResponse.json({ success: true, shipment: updatedShipment, sync: liveSync })
}
