export interface CronEnv {
  TARGET_BASE_URL?: string
  CRON_SECRET?: string
  ENABLE_REORDER_REMINDERS?: string
}

export interface JobCallResult {
  job: string
  url: string
  method: 'GET' | 'POST'
  status: number
  ok: boolean
  error?: string
  durationMs: number
}

const DEFAULT_BASE_URL = 'https://nutytales.com'
const REQUEST_TIMEOUT_MS = 15_000

async function callCronEndpoint(
  env: CronEnv,
  job: string,
  path: string,
  method: 'GET' | 'POST'
): Promise<JobCallResult> {
  const baseUrl = (env.TARGET_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '')
  const url = `${baseUrl}${path}`
  const startedAt = Date.now()

  if (!env.CRON_SECRET || !env.CRON_SECRET.trim()) {
    return {
      job,
      url,
      method,
      status: 0,
      ok: false,
      error: 'CRON_SECRET is not configured',
      durationMs: Date.now() - startedAt,
    }
  }

  try {
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${env.CRON_SECRET.trim()}`,
        'Content-Type': 'application/json',
        'X-Cron-Worker': 'nutytales-cron',
        'X-Cron-Job': job,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })

    if (!response.ok) {
      return {
        job,
        url,
        method,
        status: response.status,
        ok: false,
        error: `HTTP ${response.status} ${response.statusText || ''}`.trim(),
        durationMs: Date.now() - startedAt,
      }
    }

    return {
      job,
      url,
      method,
      status: response.status,
      ok: true,
      durationMs: Date.now() - startedAt,
    }
  } catch (err: unknown) {
    return {
      job,
      url,
      method,
      status: 0,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      durationMs: Date.now() - startedAt,
    }
  }
}

export async function runScheduledTasks(
  cron: string,
  env: CronEnv
): Promise<JobCallResult[]> {
  const results: JobCallResult[] = []

  if (cron === '*/5 * * * *') {
    results.push(await callCronEndpoint(env, 'ops-jobs', '/api/cron/ops-jobs', 'POST'))
    return results
  }

  if (cron === '0 2 * * *') {
    results.push(await callCronEndpoint(env, 'merchant-daily', '/api/cron/merchant-daily', 'GET'))
    results.push(await callCronEndpoint(env, 'indexnow', '/api/cron/indexnow', 'POST'))
    // Kept disabled until legacy `orders` vs `store_orders` table mismatch is resolved
    if (env.ENABLE_REORDER_REMINDERS === 'true') {
      results.push(await callCronEndpoint(env, 'reorder-reminders', '/api/cron/reorder-reminders', 'POST'))
    }
    return results
  }

  results.push({
    job: 'unknown-cron',
    url: '',
    method: 'POST',
    status: 0,
    ok: false,
    error: `Unhandled cron expression: ${cron}`,
    durationMs: 0,
  })
  return results
}

const worker = {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/health') {
      return new Response(
        JSON.stringify({ ok: true, worker: 'nutytales-cron', schedulingActivated: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }
    return new Response('Not Found', { status: 404 })
  },

  async scheduled(
    controller: { cron: string },
    env: CronEnv,
    ctx: { waitUntil(promise: Promise<unknown>): void }
  ): Promise<void> {
    ctx.waitUntil(
      runScheduledTasks(controller.cron, env).then((results) => {
        for (const res of results) {
          if (res.ok) {
            console.info(`[nutytales-cron] OK job=${res.job} status=${res.status} ms=${res.durationMs}`)
          } else {
            // Never log Authorization header or CRON_SECRET
            console.error(`[nutytales-cron] FAIL job=${res.job} status=${res.status} error=${res.error} ms=${res.durationMs}`)
          }
        }
      })
    )
  },
}

export default worker
