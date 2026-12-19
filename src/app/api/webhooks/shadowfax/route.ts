import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase'
import { applyShadowfaxWebhookPayload } from '@/lib/orders/shadowfax-sync'

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function extractProvidedSecret(request: Request): string {
  const headerSecret =
    request.headers.get('x-shadowfax-secret') ||
    request.headers.get('x-webhook-secret') ||
    ''
  if (headerSecret.trim()) return headerSecret.trim()

  const auth = request.headers.get('authorization') || ''
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim()
  if (auth.startsWith('Token ')) return auth.slice(6).trim()

  const url = new URL(request.url)
  return (url.searchParams.get('token') || url.searchParams.get('secret') || '').trim()
}

export async function POST(request: Request) {
  const expectedSecret = process.env.SHADOWFAX_WEBHOOK_SECRET?.trim()
  if (!expectedSecret) {
    return NextResponse.json(
      { success: false, error: 'Shadowfax webhook secret is not configured.' },
      { status: 503 }
    )
  }

  const providedSecret = extractProvidedSecret(request)
  if (!providedSecret || !safeEqual(providedSecret, expectedSecret)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = getSupabaseAdmin()
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON payload' }, { status: 400 })
  }

  try {
    const result = await applyShadowfaxWebhookPayload(supabase, payload)
    // Always ACK 200 for valid authenticated webhooks so Shadowfax doesn't endlessly retry unknown AWBs
    return NextResponse.json({ success: true, ...result })
  } catch (err: any) {
    console.error('[Shadowfax Webhook] Error processing event:', err?.message || err)
    return NextResponse.json(
      { success: false, error: 'Unable to process webhook event' },
      { status: 500 }
    )
  }
}
