import { NextRequest, NextResponse } from 'next/server'

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret) {
    const auth = req.headers.get('authorization')
    if (auth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 500 })
  }

  // Target orders delivered 21 days ago
  const targetDate = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000)
  const dayStart = new Date(targetDate)
  dayStart.setUTCHours(0, 0, 0, 0)
  const dayEnd = new Date(targetDate)
  dayEnd.setUTCHours(23, 59, 59, 999)

  const ordersRes = await fetch(
    `${supabaseUrl}/rest/v1/orders?status=eq.delivered&delivered_at=gte.${dayStart.toISOString()}&delivered_at=lte.${dayEnd.toISOString()}&select=id,customer_email,customer_name,product_name,product_slug`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    }
  )

  if (!ordersRes.ok) {
    return NextResponse.json({ error: 'Failed to query orders' }, { status: 500 })
  }

  const orders: Array<{
    id: string
    customer_email?: string
    customer_name?: string
    product_name?: string
    product_slug?: string
  }> = await ordersRes.json()

  const resendKey = process.env.RESEND_API_KEY
  let sentCount = 0

  for (const order of orders) {
    if (!order.customer_email) continue

    const productName = order.product_name || 'your NutyTales Dry Fruits pack'
    const reorderUrl = `https://nutytales.com/shop/${order.product_slug || 'medjool-dates-premium'}`

    if (resendKey) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendKey}`,
        },
        body: JSON.stringify({
          from: process.env.RECOVERY_EMAIL_FROM || 'NutyTales <orders@nutytales.com>',
          to: [order.customer_email],
          subject: `Time for a fresh refill of ${productName}? (₹50 off / Free Sector 128 Noida delivery)`,
          html: `
            <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1A1614;">
              <h2>Hi ${order.customer_name || 'there'},</h2>
              <p>It has been 21 days since your <strong>${productName}</strong> was delivered — right around when most pouches run low.</p>
              <p>Reorder your fresh batch in one click and enjoy <strong>Free same-day delivery in Sector 128 Noida</strong> or <strong>₹50 off your refill pack</strong> (use code <code>REFILL50</code>):</p>
              <p style="margin:24px 0;">
                <a href="${reorderUrl}" style="background:#176B68;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;">Reorder ${productName} →</a>
              </p>
            </div>
          `,
        }),
      }).catch((err) => console.error('[Reorder Cron] Email error:', err))
    }

    await fetch(`${supabaseUrl}/rest/v1/reorder_reminders_sent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Prefer: 'resolution=ignore-duplicates',
      },
      body: JSON.stringify({ order_id: order.id, email: order.customer_email }),
    }).catch(() => {})

    sentCount++
  }

  return NextResponse.json({ processed: orders.length, sent: sentCount })
}
