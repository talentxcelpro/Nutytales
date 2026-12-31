import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockState = {
  jobs: [] as any[],
  incidents: [] as any[],
  rpcCalls: [] as Array<{ fn: string; args?: any }>,
}

const mockSupabase = {
  rpc: vi.fn(async (fn: string, args?: any) => {
    mockState.rpcCalls.push({ fn, args })
    if (fn === 'claim_ops_jobs') {
      const due = mockState.jobs.filter((j) => j.status === 'PENDING').slice(0, args?.p_limit || 10)
      due.forEach((j) => {
        j.status = 'PROCESSING'
        j.attempts += 1
      })
      return { data: due.map((j) => ({ ...j })), error: null }
    }
    if (fn === 'release_expired_inventory_reservations') {
      return { data: 2, error: null }
    }
    return { data: null, error: null }
  }),
  from: vi.fn((table: string) => ({
    upsert: vi.fn((row: any, opts?: any) => {
      const exists =
        opts?.onConflict === 'idempotency_key' &&
        row.idempotency_key &&
        mockState.jobs.some((j) => j.idempotency_key === row.idempotency_key)
      if (!exists && table === 'ops_job_queue') {
        mockState.jobs.push({ id: `job-${mockState.jobs.length + 1}`, attempts: 0, ...row })
      }
      return {
        select: () => ({
          maybeSingle: async () => ({
            data: exists ? null : { id: `job-${mockState.jobs.length}` },
            error: null,
          }),
        }),
      }
    }),
    update: vi.fn((patch: any) => ({
      eq: async (col: string, val: any) => {
        const target = mockState.jobs.find((j) => j[col] === val)
        if (target) Object.assign(target, patch)
        return { error: null }
      },
    })),
    insert: vi.fn((row: any) => {
      if (table === 'ops_incidents') {
        mockState.incidents.push({ id: `inc-${mockState.incidents.length + 1}`, ...row })
      }
      return {
        select: () => ({
          maybeSingle: async () => ({ data: { id: `inc-${mockState.incidents.length}` }, error: null }),
        }),
      }
    }),
  })),
}

const mockSendTextMessage = vi.fn()

vi.mock('../src/lib/supabase', () => ({
  getSupabaseAdmin: () => mockSupabase,
}))

vi.mock('../src/lib/whatsapp/provider', () => ({
  getWhatsAppProvider: () => ({
    sendTextMessage: mockSendTextMessage,
  }),
}))

import { enqueueOpsJob, runOpsJobCycle } from '../src/lib/whatsapp/ops-controller'

describe('Phase 2 Controlled ops-jobs Verification (Mocked — Zero Prod Writes)', () => {
  beforeEach(() => {
    mockState.jobs = []
    mockState.incidents = []
    mockState.rpcCalls = []
    mockSendTextMessage.mockReset()
  })

  it('prevents duplicate jobs via idempotency_key and runs release_expired_reservations once', async () => {
    const first = await enqueueOpsJob({
      jobType: 'release_expired_reservations',
      payload: {},
      idempotencyKey: 'release_expired_2026-12-31T08:0',
    })
    const dup = await enqueueOpsJob({
      jobType: 'release_expired_reservations',
      payload: {},
      idempotencyKey: 'release_expired_2026-12-31T08:0',
    })

    expect(first).toBeTruthy()
    expect(dup).toBeNull()
    expect(mockState.jobs).toHaveLength(1)

    const summary = await runOpsJobCycle('nutytales', 10)
    expect(summary).toEqual({ claimed: 1, completed: 1, retried: 0, deadLettered: 0 })
    expect(mockState.jobs[0].status).toBe('COMPLETED')
    expect(mockState.rpcCalls.some((c) => c.fn === 'release_expired_inventory_reservations')).toBe(true)
  })

  it('retries failed outbound WhatsApp jobs with exponential backoff before dead-lettering', async () => {
    mockSendTextMessage.mockResolvedValue({ success: false, messageId: '', error: 'Meta rate limit 429' })

    await enqueueOpsJob({
      jobType: 'send_whatsapp',
      payload: { to: '+919999999999', text: 'Test retry' },
      idempotencyKey: 'retry_send_wamid_1',
      maxAttempts: 2,
    })

    // Attempt 1: fails -> scheduled for retry (PENDING)
    const run1 = await runOpsJobCycle('nutytales', 10)
    expect(run1).toEqual({ claimed: 1, completed: 0, retried: 1, deadLettered: 0 })
    expect(mockState.jobs[0].status).toBe('PENDING')
    expect(mockState.jobs[0].attempts).toBe(1)
    expect(mockState.jobs[0].last_error).toContain('429')
    expect(mockState.incidents).toHaveLength(0)

    // Attempt 2: hits max_attempts -> dead-lettered (FAILED) + HIGH incident recorded
    const run2 = await runOpsJobCycle('nutytales', 10)
    expect(run2).toEqual({ claimed: 1, completed: 0, retried: 0, deadLettered: 1 })
    expect(mockState.jobs[0].status).toBe('FAILED')
    expect(mockState.jobs[0].attempts).toBe(2)
    expect(mockState.incidents).toHaveLength(1)
    expect(mockState.incidents[0].severity).toBe('HIGH')
  })

  it('completes WhatsApp job cleanly when provider succeeds', async () => {
    mockSendTextMessage.mockResolvedValue({ success: true, messageId: 'wamid.OK_123' })

    await enqueueOpsJob({
      jobType: 'send_whatsapp',
      payload: { to: '+919999999999', text: 'Hello' },
      idempotencyKey: 'retry_send_wamid_ok',
    })

    const summary = await runOpsJobCycle('nutytales', 10)
    expect(summary).toEqual({ claimed: 1, completed: 1, retried: 0, deadLettered: 0 })
    expect(mockState.jobs[0].status).toBe('COMPLETED')
    expect(mockState.jobs[0].last_error).toBeNull()
  })
})
