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

export function getShipmentProvider(slug = 'manual'): ShipmentProvider {
  // Future providers (e.g. Shiprocket, Delhivery) plug in here without changing order core.
  switch (slug) {
    case 'manual':
    default:
      return new ManualCourierProvider()
  }
}
