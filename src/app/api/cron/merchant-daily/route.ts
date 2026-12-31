import { NextRequest, NextResponse } from 'next/server'
import { runMerchantFeedAudit } from '@/lib/merchant-audit'
import { isValidCronRequest } from '@/lib/auth/cron-auth'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  if (!isValidCronRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const report = runMerchantFeedAudit()
  return NextResponse.json({
    ok: true,
    schedule: '07:00 IST daily',
    report,
  })
}
