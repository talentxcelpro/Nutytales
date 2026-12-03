export async function sendMetaCapiPurchase(params: {
  orderId: string
  valueInr: number
  currency?: string
  email?: string
  phone?: string
}) {
  const pixelId = process.env.META_PIXEL_ID || process.env.NEXT_PUBLIC_META_PIXEL_ID
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN
  if (!pixelId || !accessToken || !params.orderId) return

  const eventId = `order_${params.orderId}`
  const payload = {
    data: [
      {
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId,
        action_source: 'website',
        custom_data: {
          currency: params.currency || 'INR',
          value: params.valueInr,
          order_id: params.orderId,
          is_high_aov_bundle: params.valueInr >= 1500,
        },
      },
    ],
  }

  try {
    await fetch(`https://graph.facebook.com/v21.0/${pixelId}/events?access_token=${accessToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch {
    // Non-blocking telemetry
  }
}
