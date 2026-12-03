// ─── Nuty Tales — Cashfree Payment Gateway Server Helper ─────────────────────
// Uses Cashfree PG API v2023-08-01 (Sandbox by default).
// All credentials remain server-side; never import this file in client components.

import crypto from 'crypto'

export const CASHFREE_API_VERSION = '2023-08-01'

export function getCashfreeConfig() {
  const appId = process.env.CASHFREE_APP_ID ?? ''
  const secretKey = process.env.CASHFREE_SECRET_KEY ?? ''
  const env = (process.env.CASHFREE_ENVIRONMENT ?? 'sandbox').toLowerCase()
  const baseUrl =
    env === 'production'
      ? 'https://api.cashfree.com/pg'
      : 'https://sandbox.cashfree.com/pg'

  return { appId, secretKey, env, baseUrl }
}

export function ensureCashfreeConfigured() {
  const { appId, secretKey } = getCashfreeConfig()
  if (!appId || !secretKey) {
    throw new Error(
      'Cashfree credentials are not configured. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY.'
    )
  }
}

export async function cashfreeFetch<T = any>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  ensureCashfreeConfigured()
  const { appId, secretKey, baseUrl } = getCashfreeConfig()

  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'x-client-id': appId,
      'x-client-secret': secretKey,
      'x-api-version': CASHFREE_API_VERSION,
      'Content-Type': 'application/json',
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`Cashfree API error (${response.status}): ${errText}`)
  }

  return response.json() as Promise<T>
}

/**
 * Verifies Cashfree webhook signature using raw request body + x-webhook-timestamp.
 * Formula: base64(HMAC_SHA256(secretKey, timestamp + rawBody))
 */
export function verifyCashfreeWebhookSignature(
  rawBody: string,
  timestamp: string | null,
  signature: string | null
): boolean {
  const { secretKey } = getCashfreeConfig()
  if (!secretKey || !timestamp || !signature) return false

  const expected = crypto
    .createHmac('sha256', secretKey)
    .update(`${timestamp}${rawBody}`)
    .digest('base64')

  const expectedBuf = Buffer.from(expected, 'utf8')
  const actualBuf = Buffer.from(signature, 'utf8')
  if (expectedBuf.length !== actualBuf.length) return false

  return crypto.timingSafeEqual(expectedBuf, actualBuf)
}
