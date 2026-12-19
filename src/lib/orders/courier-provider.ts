import type { ShipmentStatus } from './types'

export interface CreateShipmentInput {
  orderId: string
  orderNumber: string
  courierName: string
  courierSlug?: string
  trackingNumber?: string
  trackingUrl?: string
  shippingMethod?: string
  estimatedDelivery?: string | null
  shippingNotes?: string | null
}

export interface ShipmentProviderResult {
  success: boolean
  trackingNumber?: string
  trackingUrl?: string
  providerReference?: string
  labelUrl?: string
  error?: string
}

export interface TrackingWebhookEvent {
  trackingNumber: string
  status: ShipmentStatus
  title: string
  description: string
  location?: string
  eventTimestamp: string
  providerReference?: string
}

export interface ShipmentProvider {
  readonly slug: string
  readonly name: string
  createShipment(input: CreateShipmentInput): Promise<ShipmentProviderResult>
  generateLabel?(shipmentId: string): Promise<{ labelUrl?: string; error?: string }>
  retrieveTracking?(trackingNumber: string): Promise<TrackingWebhookEvent[]>
  cancelShipment?(shipmentId: string): Promise<{ success: boolean; error?: string }>
  parseWebhookEvent?(payload: unknown, signature?: string): Promise<TrackingWebhookEvent | null>
}

export type UiTrackingStage =
  | 'Booked'
  | 'Picked Up'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Failed'
  | 'Returned'

const COURIER_TRACKING_TEMPLATES: Array<{ match: string; template: string }> = [
  { match: 'shadowfax', template: 'https://track.shadowfax.in/track?waybill={AWB}' },
  { match: 'delhivery', template: 'https://www.delhivery.com/track/package/{AWB}' },
  { match: 'bluedart', template: 'https://www.bluedart.com/tracking?trackFor=0&trackNo={AWB}' },
  { match: 'blue dart', template: 'https://www.bluedart.com/tracking?trackFor=0&trackNo={AWB}' },
  { match: 'shiprocket', template: 'https://shiprocket.co/tracking/{AWB}' },
  { match: 'dtdc', template: 'https://www.dtdc.in/tracking.asp?strCnno={AWB}' },
  { match: 'xpressbees', template: 'https://www.xpressbees.com/shipment/tracking?awbNo={AWB}' },
  { match: 'ekart', template: 'https://ekartlogistics.com/shipmenttrack/{AWB}' },
  { match: 'india post', template: 'https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx' },
  { match: 'ecom', template: 'https://ecomexpress.in/tracking/?awb_field={AWB}' },
]

export function resolveCourierTrackingUrl(
  courierName: string,
  trackingNumber: string,
  explicitUrl?: string
): string {
  const cleanExplicit = String(explicitUrl || '').trim()
  if (cleanExplicit) return cleanExplicit
  const awb = String(trackingNumber || '').trim()
  if (!awb) return ''
  const lower = String(courierName || '').toLowerCase()
  const matched = COURIER_TRACKING_TEMPLATES.find((c) => lower.includes(c.match))
  if (!matched) return ''
  return matched.template.replace('{AWB}', encodeURIComponent(awb))
}

export function mapShipmentStatusToUiStage(status?: string | null): UiTrackingStage {
  switch ((status || '').toLowerCase()) {
    case 'picked_up':
      return 'Picked Up'
    case 'in_transit':
    case 'at_sorting_hub':
    case 'arrived_at_destination_hub':
      return 'In Transit'
    case 'out_for_delivery':
      return 'Out for Delivery'
    case 'delivered':
      return 'Delivered'
    case 'delivery_failed':
    case 'exception':
      return 'Failed'
    case 'returned_to_sender':
      return 'Returned'
    case 'label_created':
    default:
      return 'Booked'
  }
}

export function mapUiStageToShipmentStatus(stage?: string | null): ShipmentStatus {
  switch ((stage || '').toLowerCase()) {
    case 'picked up':
    case 'picked_up':
      return 'picked_up'
    case 'in transit':
    case 'in_transit':
      return 'in_transit'
    case 'out for delivery':
    case 'out_for_delivery':
      return 'out_for_delivery'
    case 'delivered':
      return 'delivered'
    case 'failed':
    case 'delivery_failed':
      return 'delivery_failed'
    case 'returned':
    case 'returned_to_sender':
      return 'returned_to_sender'
    case 'booked':
    case 'label_created':
    default:
      return 'label_created'
  }
}

export class ManualCourierProvider implements ShipmentProvider {
  readonly slug = 'manual'
  readonly name = 'Manual Courier Dispatch'

  async createShipment(input: CreateShipmentInput): Promise<ShipmentProviderResult> {
    const trackingNumber = String(input.trackingNumber || '').trim()
    const trackingUrl = resolveCourierTrackingUrl(input.courierName, trackingNumber, input.trackingUrl)
    return {
      success: true,
      trackingNumber,
      trackingUrl,
      providerReference: `manual:${input.orderNumber}:${Date.now()}`,
    }
  }
}

export class ShadowfaxCourierProvider implements ShipmentProvider {
  readonly slug = 'shadowfax'
  readonly name = 'Shadowfax'

  private getBaseUrl(): string {
    return (process.env.SHADOWFAX_API_BASE_URL || 'https://dale.shadowfax.in').replace(/\/+$/, '')
  }

  async createShipment(input: CreateShipmentInput): Promise<ShipmentProviderResult> {
    const trackingNumber = String(input.trackingNumber || '').trim()
    const trackingUrl = resolveCourierTrackingUrl(
      input.courierName || this.name,
      trackingNumber,
      input.trackingUrl
    )
    return {
      success: true,
      trackingNumber,
      trackingUrl,
      providerReference: `shadowfax:${input.orderNumber}:${trackingNumber || Date.now()}`,
    }
  }

  async retrieveTracking(trackingNumber: string): Promise<TrackingWebhookEvent[]> {
    const awb = String(trackingNumber || '').trim()
    const token = process.env.SHADOWFAX_API_TOKEN?.trim()
    if (!awb || !token) return []

    const url = `${this.getBaseUrl()}/api/v4/clients/orders/${encodeURIComponent(awb)}/track/`
    const authHeader =
      token.startsWith('Token ') || token.startsWith('Bearer ') ? token : `Token ${token}`

    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
    })

    if (!res.ok) {
      throw new Error(`Shadowfax tracking API returned HTTP ${res.status}`)
    }

    const data = (await res.json()) as {
      order_details?: {
        awb_number?: string
        promised_delivery_date?: string
        status?: string
        status_display?: string
      }
      tracking_details?: Array<{
        created?: string
        location?: string
        status_id?: string
        status?: string
        remarks?: string
        awb_number?: string
      }>
    }

    const details = Array.isArray(data?.tracking_details) ? data.tracking_details : []
    const events: TrackingWebhookEvent[] = details
      .map((item) => {
        const rawCode = String(item.status_id || '').trim().toLowerCase()
        const status = mapShadowfaxStatusToShipmentStatus(rawCode)
        const timestamp = item.created ? new Date(item.created).toISOString() : new Date().toISOString()
        const title = String(item.status || rawCode.replace(/_/g, ' ') || 'Shipment Update').trim()
        const description = String(item.remarks || title).trim()
        const location = item.location ? String(item.location).trim() : undefined
        return {
          trackingNumber: String(item.awb_number || data?.order_details?.awb_number || awb).trim(),
          status,
          title,
          description,
          location,
          eventTimestamp: timestamp,
          providerReference: `shadowfax:${awb}:${rawCode || 'evt'}:${timestamp}`,
        }
      })
      .sort((a, b) => new Date(a.eventTimestamp).getTime() - new Date(b.eventTimestamp).getTime())

    return events
  }

  async parseWebhookEvent(payload: unknown): Promise<TrackingWebhookEvent | null> {
    if (!payload || typeof payload !== 'object') return null
    const p = payload as Record<string, unknown>
    const awb = String(p.awb_number || p.awb || p.tracking_number || '').trim()
    if (!awb) return null

    const rawCode = String(p.event || p.status_id || '').trim().toLowerCase()
    const statusLabel = String(p.status || '').trim()
    const status = mapShadowfaxStatusToShipmentStatus(rawCode || statusLabel.toLowerCase())
    const title = statusLabel || rawCode.replace(/_/g, ' ') || 'Shipment Update'
    const comments = String(p.comments || p.remarks || '').trim()
    const riderNote =
      p.rider_name && String(p.rider_name).trim()
        ? ` Delivery partner: ${String(p.rider_name).trim()}.`
        : ''
    const description = `${comments || title}${riderNote}`.trim()
    const location = p.current_location ? String(p.current_location).trim() : undefined
    const rawTs = p.event_timestamp || p.timestamp || p.created
    const parsedTs = rawTs ? new Date(String(rawTs)) : new Date()
    const eventTimestamp = Number.isNaN(parsedTs.getTime())
      ? new Date().toISOString()
      : parsedTs.toISOString()

    return {
      trackingNumber: awb,
      status,
      title,
      description,
      location,
      eventTimestamp,
      providerReference: `shadowfax:${awb}:${rawCode || 'webhook'}:${eventTimestamp}`,
    }
  }
}

export function isShadowfaxCourier(courierName?: string | null, courierSlug?: string | null): boolean {
  return (
    String(courierSlug || '').toLowerCase() === 'shadowfax' ||
    String(courierName || '').toLowerCase().includes('shadowfax')
  )
}

export function mapShadowfaxStatusToShipmentStatus(rawStatus?: string | null): ShipmentStatus {
  const code = String(rawStatus || '').trim().toLowerCase()
  switch (code) {
    case 'new':
    case 'order_placed':
    case 'assigned_for_pickup':
    case 'assigned_for_seller_pickup':
      return 'label_created'
    case 'picked':
    case 'picked_up':
      return 'picked_up'
    case 'recd_at_fwd_hub':
    case 'received at forward hub':
    case 'in_transit':
      return 'in_transit'
    case 'ofd':
    case 'out_for_delivery':
    case 'out for delivery':
      return 'out_for_delivery'
    case 'delivered':
      return 'delivered'
    case 'cid':
    case 'nc':
    case 'na':
    case 'on_hold':
    case 'reopen_ndr':
    case 'delivery_failed':
      return 'delivery_failed'
    case 'rto':
    case 'rto_d':
    case 'rts':
    case 'rts_d':
    case 'cancelled_by_customer':
    case 'returned_to_sender':
      return 'returned_to_sender'
    case 'lost':
    case 'exception':
      return 'exception'
    default:
      if (code.includes('deliver') && !code.includes('out')) return 'delivered'
      if (code.includes('out for delivery')) return 'out_for_delivery'
      if (code.includes('pick')) return 'picked_up'
      if (code.includes('rto') || code.includes('rts') || code.includes('return')) return 'returned_to_sender'
      if (code.includes('hub') || code.includes('transit')) return 'in_transit'
      return 'in_transit'
  }
}

export function getShipmentProvider(slug = 'manual'): ShipmentProvider {
  switch ((slug || 'manual').toLowerCase()) {
    case 'shadowfax':
      return new ShadowfaxCourierProvider()
    case 'manual':
    default:
      return new ManualCourierProvider()
  }
}
