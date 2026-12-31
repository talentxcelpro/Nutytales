import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runScheduledTasks } from '../workers/nutytales-cron/src/index'

describe('nutytales-cron isolated Worker (Phase 1)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('fails closed without making network calls when CRON_SECRET is missing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const results = await runScheduledTasks('*/5 * * * *', { TARGET_BASE_URL: 'https://nutytales.com' })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(results).toHaveLength(1)
    expect(results[0].ok).toBe(false)
    expect(results[0].error).toBe('CRON_SECRET is not configured')
  })

  it('sends authenticated POST to /api/cron/ops-jobs for */5 * * * *', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    )

    const results = await runScheduledTasks('*/5 * * * *', {
      TARGET_BASE_URL: 'https://nutytales.com',
      CRON_SECRET: 'test-secret-value',
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0]
    expect(url).toBe('https://nutytales.com/api/cron/ops-jobs')
    expect(init?.method).toBe('POST')
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-secret-value')
    expect(results[0].ok).toBe(true)
    expect(results[0].status).toBe(200)
  })

  it('runs merchant-daily and indexnow for 0 2 * * * while keeping reorder-reminders disabled', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 })
    )

    const results = await runScheduledTasks('0 2 * * *', {
      TARGET_BASE_URL: 'https://nutytales.com',
      CRON_SECRET: 'test-secret-value',
      ENABLE_REORDER_REMINDERS: 'false',
    })

    expect(results.map((r) => r.job)).toEqual(['merchant-daily', 'indexnow'])
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(results.every((r) => r.ok)).toBe(true)
  })

  it('records HTTP failures cleanly without throwing', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' })
    )

    const results = await runScheduledTasks('*/5 * * * *', {
      TARGET_BASE_URL: 'https://nutytales.com',
      CRON_SECRET: 'wrong-secret',
    })

    expect(results[0].ok).toBe(false)
    expect(results[0].status).toBe(401)
    expect(results[0].error).toContain('401')
  })

  it('handles unhandled cron expressions safely', async () => {
    const results = await runScheduledTasks('0 12 * * *', {
      CRON_SECRET: 'test-secret-value',
    })
    expect(results[0].ok).toBe(false)
    expect(results[0].error).toContain('Unhandled cron expression')
  })
})
