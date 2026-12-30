import { getSupabaseAdmin } from '@/lib/supabase'

export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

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
