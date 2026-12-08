import { getCloudflareContext } from '@opennextjs/cloudflare'

export interface SendEmailInput {
  to: string
  subject: string
  html: string
  text: string
  from?: string
  idempotencyKey?: string
}

export interface SendEmailResult {
  sent: boolean
  messageId?: string
  skipped?: boolean
  error?: string
}

export const EMAIL_SENDERS = {
  orders: 'orders@nutytales.com',
  payment: 'payment@nutytales.com',
  feedback: 'feedback@nutytales.com',
  support: 'support@nutytales.com',
} as const

const DEFAULT_FROM = EMAIL_SENDERS.orders
const sentKeys = new Set<string>()

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

export async function sendTransactionalEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const to = (input.to || '').trim()
  if (!isValidEmail(to)) {
    return { sent: false, error: 'Invalid recipient email address' }
  }

  if (input.idempotencyKey) {
    if (sentKeys.has(input.idempotencyKey)) {
      return { sent: false, skipped: true }
    }
    sentKeys.add(input.idempotencyKey)
  }

  let emailBinding: { send: (msg: Record<string, unknown>) => Promise<{ messageId?: string }> } | undefined
  try {
    const ctx = await getCloudflareContext({ async: true })
    emailBinding = (ctx?.env as unknown as Record<string, unknown>)?.EMAIL as typeof emailBinding
  } catch {
    // Local Node dev without Wrangler binding
  }

  if (!emailBinding || typeof emailBinding.send !== 'function') {
    console.info('[EmailService] EMAIL binding unavailable (local/dev); skipping send:', {
      to,
      subject: input.subject,
      idempotencyKey: input.idempotencyKey,
    })
    return { sent: false, skipped: true }
  }

  const payload = {
    to,
    from: input.from || DEFAULT_FROM,
    subject: input.subject,
    html: input.html,
    text: input.text,
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await emailBinding.send(payload)
      console.info('[EmailService] Sent:', { to, subject: input.subject, messageId: res?.messageId })
      return { sent: true, messageId: res?.messageId }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error(`[EmailService] Attempt ${attempt} failed:`, msg)
      if (attempt === 2) {
        return { sent: false, error: msg }
      }
    }
  }

  return { sent: false, error: 'Unknown email dispatch error' }
}
