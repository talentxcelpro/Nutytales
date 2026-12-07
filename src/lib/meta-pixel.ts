declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void
    _fbq?: unknown
  }
}

export const META_PIXEL_ID = '1497432295617634'

export interface MetaPixelParams {
  content_ids?: string[]
  content_name?: string
  content_type?: 'product' | 'product_group'
  value?: number
  currency?: string
  num_items?: number
}

export function trackMetaEvent(
  eventName: 'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Purchase',
  params?: MetaPixelParams,
  eventId?: string
) {
  if (typeof window === 'undefined' || typeof window.fbq !== 'function') return
  if (params) {
    window.fbq('track', eventName, params, eventId ? { eventID: eventId } : undefined)
  } else {
    window.fbq('track', eventName)
  }
}
