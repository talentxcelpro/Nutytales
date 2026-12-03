export function trackMetaEvent(
  eventName: 'AddToCart' | 'InitiateCheckout' | 'Purchase',
  params: {
    value: number
    currency?: string
    content_ids: string[]
    content_type?: string
    is_high_aov_bundle?: boolean
  },
  eventId?: string
) {
  if (typeof window === 'undefined') return

  const payload = {
    ...params,
    currency: params.currency || 'INR',
    content_type: params.content_type || 'product',
    is_high_aov_bundle: params.is_high_aov_bundle ?? params.value >= 1500,
  }

  // 1. Meta Browser Pixel (with eventID for CAPI deduplication)
  const w = window as unknown as {
    fbq?: (...args: unknown[]) => void
    gtag?: (...args: unknown[]) => void
  }

  if (typeof w.fbq === 'function') {
    w.fbq('track', eventName, payload, eventId ? { eventID: eventId } : undefined)
  }

  // 2. Google Ads / GA4 Ecommerce Event
  if (typeof w.gtag === 'function') {
    const gaEvent =
      eventName === 'AddToCart'
        ? 'add_to_cart'
        : eventName === 'InitiateCheckout'
        ? 'begin_checkout'
        : 'purchase'

    w.gtag('event', gaEvent, {
      currency: payload.currency,
      value: payload.value,
      transaction_id: eventId,
      items: payload.content_ids.map((id) => ({ item_id: id })),
    })
  }
}
