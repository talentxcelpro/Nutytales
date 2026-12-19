import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  isShadowfaxCourier,
  mapShadowfaxStatusToShipmentStatus,
  resolveCourierTrackingUrl,
  ShadowfaxCourierProvider,
  getShipmentProvider,
} from '@/lib/orders/courier-provider'

describe('Shadowfax courier provider', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.SHADOWFAX_API_TOKEN
    delete process.env.SHADOWFAX_API_BASE_URL
  })

  it('detects Shadowfax courier by name or slug', () => {
    expect(isShadowfaxCourier('Shadowfax', 'manual')).toBe(true)
    expect(isShadowfaxCourier('Shadowfax Express', undefined)).toBe(true)
    expect(isShadowfaxCourier('Custom Carrier', 'shadowfax')).toBe(true)
    expect(isShadowfaxCourier('Delhivery', 'manual')).toBe(false)
    expect(getShipmentProvider('shadowfax')).toBeInstanceOf(ShadowfaxCourierProvider)
  })

  it('resolves Shadowfax tracking URL from AWB', () => {
    expect(resolveCourierTrackingUrl('Shadowfax', 'SF123456')).toBe(
      'https://track.shadowfax.in/track?waybill=SF123456'
    )
    expect(resolveCourierTrackingUrl('Delhivery Express', 'DL999')).toBe(
      'https://www.delhivery.com/track/package/DL999'
    )
  })

  it('maps Shadowfax forward status codes accurately', () => {
    expect(mapShadowfaxStatusToShipmentStatus('new')).toBe('label_created')
    expect(mapShadowfaxStatusToShipmentStatus('assigned_for_pickup')).toBe('label_created')
    expect(mapShadowfaxStatusToShipmentStatus('picked')).toBe('picked_up')
    expect(mapShadowfaxStatusToShipmentStatus('recd_at_fwd_hub')).toBe('in_transit')
    expect(mapShadowfaxStatusToShipmentStatus('ofd')).toBe('out_for_delivery')
    expect(mapShadowfaxStatusToShipmentStatus('delivered')).toBe('delivered')
    expect(mapShadowfaxStatusToShipmentStatus('nc')).toBe('delivery_failed')
    expect(mapShadowfaxStatusToShipmentStatus('cid')).toBe('delivery_failed')
    expect(mapShadowfaxStatusToShipmentStatus('rto')).toBe('returned_to_sender')
    expect(mapShadowfaxStatusToShipmentStatus('rts_d')).toBe('returned_to_sender')
    expect(mapShadowfaxStatusToShipmentStatus('lost')).toBe('exception')
  })

  it('parses Shadowfax forward webhook payload cleanly', async () => {
    const provider = new ShadowfaxCourierProvider()
    const event = await provider.parseWebhookEvent({
      awb_number: 'SF1234567890',
      order_id: 'NT-ORD-2026-100001',
      event_timestamp: '2026-12-19T18:45:00+05:30',
      current_location: 'DELHI HUB',
      comments: 'Item dispatched to destination hub',
      event: 'recd_at_fwd_hub',
      status: 'Received At Forward Hub',
      rider_name: '',
    })

    expect(event).not.toBeNull()
    expect(event?.trackingNumber).toBe('SF1234567890')
    expect(event?.status).toBe('in_transit')
    expect(event?.location).toBe('DELHI HUB')
    expect(event?.title).toBe('Received At Forward Hub')
    expect(event?.description).toContain('Item dispatched to destination hub')
  })

  it('returns empty array when SHADOWFAX_API_TOKEN is missing', async () => {
    const provider = new ShadowfaxCourierProvider()
    const events = await provider.retrieveTracking('SF1234567890')
    expect(events).toEqual([])
  })

  it('calls Shadowfax v4 track endpoint with Token auth and sorts chronological events', async () => {
    process.env.SHADOWFAX_API_TOKEN = 'test-sfx-token'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: 'Success',
          order_details: { awb_number: 'SF1234567890', status: 'ofd' },
          tracking_details: [
            {
              created: '2026-12-19T12:00:00Z',
              location: 'NOIDA HUB',
              status_id: 'ofd',
              status: 'Out For Delivery',
              remarks: 'Out for delivery with executive',
              awb_number: 'SF1234567890',
            },
            {
              created: '2026-12-19T06:00:00Z',
              location: 'NOIDA HUB',
              status_id: 'picked',
              status: 'Picked Up',
              remarks: 'Picked from seller',
              awb_number: 'SF1234567890',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    )

    const provider = new ShadowfaxCourierProvider()
    const events = await provider.retrieveTracking('SF1234567890')

    expect(fetchMock).toHaveBeenCalledWith(
      'https://dale.shadowfax.in/api/v4/clients/orders/SF1234567890/track/',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Token test-sfx-token',
        }),
      })
    )
    expect(events).toHaveLength(2)
    expect(events[0].status).toBe('picked_up')
    expect(events[1].status).toBe('out_for_delivery')
  })
})
