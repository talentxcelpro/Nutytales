import type { getSupabaseAdmin } from '@/lib/supabase'
import {
  isShadowfaxCourier,
  ShadowfaxCourierProvider,
  type TrackingWebhookEvent,
} from './courier-provider'
import type { ShipmentStatus } from './types'

type SupabaseAdmin = NonNullable<ReturnType<typeof getSupabaseAdmin>>

export interface SyncableShipment {
  id: string
  order_id: string
  courier_name: string
  courier_slug?: string | null
  tracking_number: string
  shipment_status: string
  shipped_at?: string | null
  delivered_at?: string | null
  updated_at?: string | null
}

const TERMINAL_STATUSES = new Set<ShipmentStatus>(['delivered', 'returned_to_sender'])
const DEFAULT_STALE_MS = 5 * 60 * 1000

function makeEventKey(status: string, timestamp: string, title: string): string {
  const tsMs = new Date(timestamp).getTime()
  const normalizedTs = Number.isNaN(tsMs) ? timestamp : new Date(tsMs).toISOString()
  return `${status.toLowerCase()}|${normalizedTs}|${title.trim().toLowerCase()}`
}

async function applyTrackingEvents(
  supabase: SupabaseAdmin,
  shipment: SyncableShipment,
  events: TrackingWebhookEvent[],
  source: 'shadowfax_api' | 'shadowfax_webhook'
): Promise<{ inserted: number; statusChanged: boolean; latestStatus: string }> {
  if (events.length === 0) {
    return { inserted: 0, statusChanged: false, latestStatus: shipment.shipment_status }
  }

  const { data: existingEvents } = await supabase
    .from('order_tracking_events')
    .select('status, title, event_timestamp')
    .eq('order_id', shipment.order_id)

  const seen = new Set(
    (existingEvents || []).map((ev: any) =>
      makeEventKey(String(ev.status || ''), String(ev.event_timestamp || ''), String(ev.title || ''))
    )
  )

  const newRows = events
    .filter((ev) => !seen.has(makeEventKey(ev.status, ev.eventTimestamp, ev.title)))
    .map((ev) => ({
      order_id: shipment.order_id,
      shipment_id: shipment.id,
      status: ev.status,
      title: ev.title,
      description: ev.description,
      location: ev.location || null,
      event_timestamp: ev.eventTimestamp,
      source,
      is_customer_visible: true,
    }))

  if (newRows.length > 0) {
    await supabase.from('order_tracking_events').insert(newRows)
  }

  const latestEvent = [...events].sort(
    (a, b) => new Date(a.eventTimestamp).getTime() - new Date(b.eventTimestamp).getTime()
  )[events.length - 1]

  const now = new Date().toISOString()
  const nextStatus = latestEvent.status
  const statusChanged = nextStatus !== shipment.shipment_status

  const shipmentUpdates: Record<string, unknown> = {
    shipment_status: nextStatus,
    updated_at: now,
  }
  if (!shipment.shipped_at && nextStatus !== 'label_created') {
    shipmentUpdates.shipped_at = latestEvent.eventTimestamp
  }
  if (nextStatus === 'delivered' && !shipment.delivered_at) {
    shipmentUpdates.delivered_at = latestEvent.eventTimestamp
  }

  await supabase.from('store_shipments').update(shipmentUpdates).eq('id', shipment.id)

  // Keep parent order status in sync without downgrading delivered/returned orders
  if (nextStatus === 'delivered') {
    await supabase
      .from('store_orders')
      .update({
        order_status: 'delivered',
        fulfillment_status: 'delivered',
        delivered_at: latestEvent.eventTimestamp,
        updated_at: now,
      })
      .eq('id', shipment.order_id)
  } else if (nextStatus === 'returned_to_sender') {
    await supabase
      .from('store_orders')
      .update({
        order_status: 'returned',
        updated_at: now,
      })
      .eq('id', shipment.order_id)
      .neq('order_status', 'delivered')
  } else if (
    nextStatus === 'picked_up' ||
    nextStatus === 'in_transit' ||
    nextStatus === 'out_for_delivery'
  ) {
    await supabase
      .from('store_orders')
      .update({
        order_status: 'shipped',
        fulfillment_status: 'fulfilled',
        updated_at: now,
      })
      .eq('id', shipment.order_id)
      .not('order_status', 'in', '("delivered","returned","refunded","cancelled")')
  }

  return {
    inserted: newRows.length,
    statusChanged,
    latestStatus: nextStatus,
  }
}

export async function syncShadowfaxShipment(
  supabase: SupabaseAdmin,
  shipment: SyncableShipment,
  options?: { force?: boolean; staleMs?: number }
): Promise<{
  attempted: boolean
  inserted: number
  statusChanged: boolean
  latestStatus: string
  reason?: string
}> {
  if (!isShadowfaxCourier(shipment.courier_name, shipment.courier_slug)) {
    return {
      attempted: false,
      inserted: 0,
      statusChanged: false,
      latestStatus: shipment.shipment_status,
      reason: 'not_shadowfax',
    }
  }
  if (!shipment.tracking_number?.trim()) {
    return {
      attempted: false,
      inserted: 0,
      statusChanged: false,
      latestStatus: shipment.shipment_status,
      reason: 'missing_awb',
    }
  }
  if (!process.env.SHADOWFAX_API_TOKEN?.trim()) {
    return {
      attempted: false,
      inserted: 0,
      statusChanged: false,
      latestStatus: shipment.shipment_status,
      reason: 'token_not_configured',
    }
  }

  const force = Boolean(options?.force)
  if (!force && TERMINAL_STATUSES.has(shipment.shipment_status as ShipmentStatus)) {
    return {
      attempted: false,
      inserted: 0,
      statusChanged: false,
      latestStatus: shipment.shipment_status,
      reason: 'terminal_status',
    }
  }

  const staleMs = options?.staleMs ?? DEFAULT_STALE_MS
  if (!force && shipment.updated_at) {
    const ageMs = Date.now() - new Date(shipment.updated_at).getTime()
    if (!Number.isNaN(ageMs) && ageMs < staleMs) {
      return {
        attempted: false,
        inserted: 0,
        statusChanged: false,
        latestStatus: shipment.shipment_status,
        reason: 'fresh',
      }
    }
  }

  const provider = new ShadowfaxCourierProvider()
  const events = await provider.retrieveTracking(shipment.tracking_number)
  const result = await applyTrackingEvents(supabase, shipment, events, 'shadowfax_api')
  return { attempted: true, ...result }
}

export async function applyShadowfaxWebhookPayload(
  supabase: SupabaseAdmin,
  payload: unknown
): Promise<{
  handled: boolean
  reason?: string
  shipmentId?: string
  inserted?: number
  latestStatus?: string
}> {
  const provider = new ShadowfaxCourierProvider()
  const event = await provider.parseWebhookEvent(payload)
  if (!event) {
    return { handled: false, reason: 'invalid_payload' }
  }

  const { data: shipment } = await supabase
    .from('store_shipments')
    .select('id, order_id, courier_name, courier_slug, tracking_number, shipment_status, shipped_at, delivered_at, updated_at')
    .eq('tracking_number', event.trackingNumber)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!shipment) {
    return { handled: false, reason: 'shipment_not_found' }
  }

  const result = await applyTrackingEvents(supabase, shipment, [event], 'shadowfax_webhook')
  return {
    handled: true,
    shipmentId: shipment.id,
    inserted: result.inserted,
    latestStatus: result.latestStatus,
  }
}
