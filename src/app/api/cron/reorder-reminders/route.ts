import { NextRequest, NextResponse } from 'next/server'
import { isValidCronRequest } from '@/lib/auth/cron-auth'

export async function POST(req: NextRequest) {
  if (!isValidCronRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 500 })
  }

  // Target delivered orders from 21 days ago in canonical `store_orders` table
  const targetDate = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000)
  const dayStart = new Date(targetDate)
  dayStart.setUTCHours(0, 0, 0, 0)
  const dayEnd = new Date(targetDate)
  dayEnd.setUTCHours(23, 59, 59, 999)

  const ordersRes = await fetch(
    `${supabaseUrl}/rest/v1/store_orders?order_status=eq.delivered&delivered_at=gte.${dayStart.toISOString()}&delivered_at=lte.${dayEnd.toISOString()}&select=id,order_number,customer_email,customer_name`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    }
  )

  if (!ordersRes.ok) {
    return NextResponse.json({ error: 'Failed to query store_orders' }, { status: 500 })
  }

  const orders: Array<{
    id: string
    order_number?: string
    customer_email?: string
    customer_name?: string
  }> = await ordersRes.json()

  const resendKey = process.env.RESEND_API_KEY
  let sentCount = 0
  let skippedDuplicate = 0

  for (const order of orders) {
    if (!order.customer_email) continue

    // Pre-send idempotency check: never email the same order twice
    const checkRes = await fetch(
      `${supabaseUrl}/rest/v1/reorder_reminders_sent?order_id=eq.${encodeURIComponent(order.id)}&select=order_id&limit=1`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
      }
    )

    if (checkRes.ok) {
      const existing: Array<{ order_id: string }> = await checkRes.json()
      if (existing.length > 0) {
        skippedDuplicate += 1
        continue
      }
    }

    const orderRef = order.order_number || order.id
    const reorderUrl = 'https://nutytales.com/shop'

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
          subject: `Time for a fresh NutyTales refill? (Order ${orderRef})`,
          html: `
            <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1A1614;">
              <h2>Hi ${order.customer_name || 'there'},</h2>
              <p>It has been 21 days since your NutyTales order <strong>${orderRef}</strong> was delivered.</p>
              <p>Reorder your fresh batch in one click:</p>
              <p style="margin:24px 0;">
                <a href="${reorderUrl}" style="background:#176B68;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;">Shop Fresh Harvest →</a>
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

    sentCount += 1
  }

  return NextResponse.json({
    processed: orders.length,
    sent: sentCount,
    skippedDuplicate,
  })
}
