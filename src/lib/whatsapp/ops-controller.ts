import { getSupabaseAdmin } from '@/lib/supabase'
import { getWhatsAppProvider } from '@/lib/whatsapp/provider'

export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export interface OpsJobRecord {
  id: string
  brand_id: string
  job_type: string
  payload: Record<string, unknown>
  idempotency_key: string | null
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
  attempts: number
  max_attempts: number
  next_run_at: string
  last_error: string | null
}

export function calculateBackoffSeconds(attempts: number): number {
  const safeAttempts = Math.max(1, attempts)
  return Math.min(3600, Math.pow(2, safeAttempts) * 30)
}

export async function recordOpsIncident(params: {
  brandId?: string
  component: string
  severity: IncidentSeverity
  title: string
  diagnostic?: Record<string, unknown>
}) {
  const supabase = getSupabaseAdmin()
  if (!supabase) {
    console.error(`[OpsController:${params.severity}] ${params.component}: ${params.title}`, params.diagnostic)
    return null
  }

  const { data } = await supabase
    .from('ops_incidents')
    .insert({
      brand_id: params.brandId || 'nutytales',
      component: params.component,
      severity: params.severity,
      title: params.title,
      diagnostic: params.diagnostic || {},
      status: 'OPEN',
    })
    .select('id')
    .maybeSingle()

  return data?.id ?? null
}

export async function enqueueOpsJob(params: {
  brandId?: string
  jobType: string
  payload: Record<string, unknown>
  idempotencyKey?: string
  maxAttempts?: number
}) {
  const supabase = getSupabaseAdmin()
  if (!supabase) return null

  const { data } = await supabase
    .from('ops_job_queue')
    .upsert(
      {
        brand_id: params.brandId || 'nutytales',
        job_type: params.jobType,
        payload: params.payload,
        idempotency_key: params.idempotencyKey ?? null,
        max_attempts: params.maxAttempts ?? 5,
        status: 'PENDING',
        next_run_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'idempotency_key', ignoreDuplicates: true }
    )
    .select('id')
    .maybeSingle()

  return data?.id ?? null
}

export async function claimOpsJobs(brandId = 'nutytales', limit = 10): Promise<OpsJobRecord[]> {
  const supabase = getSupabaseAdmin()
  if (!supabase) return []

  const { data, error } = await supabase.rpc('claim_ops_jobs', {
    p_brand_id: brandId,
    p_limit: limit,
  })

  if (error || !Array.isArray(data)) {
    return []
  }
  return data as OpsJobRecord[]
}

export async function completeOpsJob(jobId: string): Promise<void> {
  const supabase = getSupabaseAdmin()
  if (!supabase) return
  await supabase
    .from('ops_job_queue')
    .update({ status: 'COMPLETED', last_error: null, updated_at: new Date().toISOString() })
    .eq('id', jobId)
}

export async function failOpsJob(job: OpsJobRecord, errorMessage: string): Promise<{ deadLetter: boolean; nextRunAt: string | null }> {
  const supabase = getSupabaseAdmin()
  const isDeadLetter = job.attempts >= job.max_attempts
  const nextRunAt = isDeadLetter
    ? null
    : new Date(Date.now() + calculateBackoffSeconds(job.attempts) * 1000).toISOString()

  if (supabase) {
    await supabase
      .from('ops_job_queue')
      .update({
        status: isDeadLetter ? 'FAILED' : 'PENDING',
        last_error: errorMessage.slice(0, 1000),
        next_run_at: nextRunAt ?? new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id)
  }

  if (isDeadLetter) {
    await recordOpsIncident({
      brandId: job.brand_id,
      component: job.job_type,
      severity: 'HIGH',
      title: `Job moved to dead-letter after ${job.attempts} attempts`,
      diagnostic: { jobId: job.id, idempotencyKey: job.idempotency_key, lastError: errorMessage },
    })
  }

  return { deadLetter: isDeadLetter, nextRunAt }
}

export async function executeOpsJob(job: OpsJobRecord): Promise<{ ok: boolean; detail?: string }> {
  switch (job.job_type) {
    case 'send_whatsapp': {
      const to = String(job.payload.to || '').trim()
      const text = String(job.payload.text || '').trim()
      if (!to || !text) return { ok: false, detail: 'missing_to_or_text' }
      const provider = getWhatsAppProvider()
      const res = await provider.sendTextMessage({ to, text })
      if (!res.success) return { ok: false, detail: res.error || 'send_failed' }
      return { ok: true, detail: res.messageId }
    }
    case 'release_expired_reservations': {
      const supabase = getSupabaseAdmin()
      if (!supabase) return { ok: false, detail: 'supabase_unconfigured' }
      const { data, error } = await supabase.rpc('release_expired_inventory_reservations')
      if (error) return { ok: false, detail: error.message }
      return { ok: true, detail: `released=${data ?? 0}` }
    }
    default:
      return { ok: false, detail: `unsupported_job_type:${job.job_type}` }
  }
}

export async function runOpsJobCycle(brandId = 'nutytales', limit = 10) {
  const jobs = await claimOpsJobs(brandId, limit)
  const results = { claimed: jobs.length, completed: 0, retried: 0, deadLettered: 0 }

  for (const job of jobs) {
    try {
      const outcome = await executeOpsJob(job)
      if (outcome.ok) {
        await completeOpsJob(job.id)
        results.completed += 1
      } else {
        const fail = await failOpsJob(job, outcome.detail || 'unknown_failure')
        if (fail.deadLetter) results.deadLettered += 1
        else results.retried += 1
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      const fail = await failOpsJob(job, msg)
      if (fail.deadLetter) results.deadLettered += 1
      else results.retried += 1
    }
  }

  return results
}

export async function reserveInventoryAtomic(params: {
  brandId?: string
  sku: string
  orderId: string
  quantity: number
  ttlMinutes?: number
}) {
  const supabase = getSupabaseAdmin()
  if (!supabase) return { success: false, error: 'supabase_unconfigured' }
  const { data, error } = await supabase.rpc('reserve_sku_inventory', {
    p_brand_id: params.brandId || 'nutytales',
    p_sku: params.sku,
    p_order_id: params.orderId,
    p_quantity: params.quantity,
    p_ttl_minutes: params.ttlMinutes ?? 30,
  })
  if (error) return { success: false, error: error.message }
  return data as { success: boolean; duplicate?: boolean; reservation_id?: string; error?: string; available?: number }
}

export async function releaseInventoryAtomic(orderId: string, brandId = 'nutytales') {
  const supabase = getSupabaseAdmin()
  if (!supabase) return 0
  const { data, error } = await supabase.rpc('release_sku_inventory', {
    p_brand_id: brandId,
    p_order_id: orderId,
  })
  if (error) return 0
  return Number(data ?? 0)
}

export async function getOpsHealthSummary(brandId = 'nutytales') {
  const supabase = getSupabaseAdmin()
  if (!supabase) {
    return { openIncidents: 0, pendingJobs: 0, failedJobs: 0, configured: false }
  }

  const [incidents, pending, failed] = await Promise.all([
    supabase.from('ops_incidents').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).eq('status', 'OPEN'),
    supabase.from('ops_job_queue').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).eq('status', 'PENDING'),
    supabase.from('ops_job_queue').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).eq('status', 'FAILED'),
  ])

  return {
    openIncidents: incidents.count ?? 0,
    pendingJobs: pending.count ?? 0,
    failedJobs: failed.count ?? 0,
    configured: true,
  }
}
