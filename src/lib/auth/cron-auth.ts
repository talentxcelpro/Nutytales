import crypto from 'node:crypto'

export function isValidCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) {
    // Fail closed when CRON_SECRET is not configured
    return false
  }

  const authHeader = request.headers.get('authorization') || ''
  if (!authHeader.startsWith('Bearer ')) {
    return false
  }

  const token = authHeader.slice(7).trim()
  if (!token) {
    return false
  }

  const bufA = Buffer.from(token, 'utf8')
  const bufB = Buffer.from(secret, 'utf8')
  if (bufA.length !== bufB.length) {
    return false
  }

  return crypto.timingSafeEqual(bufA, bufB)
}
