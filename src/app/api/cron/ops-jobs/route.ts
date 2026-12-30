import { NextResponse } from 'next/server'
import { enqueueOpsJob, runOpsJobCycle } from '@/lib/whatsapp/ops-controller'

export const dynamic = 'force-dynamic'

function isAuthorized(request: Request): boolean {
  const auth = request.headers.get('authorization') || ''
  const token = auth.replace(/^Bearer\s+/i, '').trim()
  const cronSecret = process.env.CRON_SECRET?.trim()
  const adminSecret = process.env.ADMIN_SECRET?.trim()
  if (!token) return false
  return Boolean((cronSecret && token === cronSecret) || (adminSecret && token === adminSecret))
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  await enqueueOpsJob({
    brandId: 'nutytales',
    jobType: 'release_expired_reservations',
    payload: {},
    idempotencyKey: `release_expired_${new Date().toISOString().slice(0, 15)}`,
  })

  const summary = await runOpsJobCycle('nutytales', 20)
  return NextResponse.json({ success: true, summary })
}
