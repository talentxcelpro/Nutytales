import { NextRequest, NextResponse } from 'next/server'
import { runMerchantFeedAudit } from '@/lib/merchant-audit'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization')
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && authHeader && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const report = runMerchantFeedAudit()
  return NextResponse.json({
    ok: true,
    schedule: '07:00 IST daily',
    report,
  })
}
