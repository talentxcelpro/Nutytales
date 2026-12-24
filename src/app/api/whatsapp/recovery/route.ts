import { NextResponse } from 'next/server'
import { getWhatsAppProvider } from '@/lib/whatsapp/provider'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      orderId,
      amountInr,
      customerPhone,
      customerName,
      customerEmail,
      itemNames,
    } = body

    if (!customerPhone) {
      return NextResponse.json(
        { success: false, error: 'Missing customer phone' },
        { status: 400 }
      )
    }

    let recoveryUrl = 'https://nutytales.com/checkout?ref=wa_ondismiss'
    const rzpKeyId = process.env.RAZORPAY_KEY_ID ?? ''
    const rzpKeySecret = process.env.RAZORPAY_KEY_SECRET ?? ''

    if (rzpKeyId && rzpKeySecret && typeof amountInr === 'number' && amountInr > 0) {
      try {
        const auth = Buffer.from(`${rzpKeyId}:${rzpKeySecret}`).toString('base64')
        const cleanPhone = String(customerPhone).replace(/\D/g, '').slice(-10)
        const linkRes = await fetch('https://api.razorpay.com/v1/payment_links', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: Math.round(amountInr * 100),
            currency: 'INR',
            accept_partial: false,
            description: `Nuty Tales Order ${orderId ? `#${orderId}` : ''}`,
            customer: {
              name: customerName || 'Customer',
              email: customerEmail || 'care@nutytales.com',
              contact: cleanPhone ? `+91${cleanPhone}` : undefined,
            },
            notify: { sms: false, email: false },
            reminder_enable: false,
            notes: { orderId: orderId || '', recovery: 'whatsapp_ondismiss' },
            callback_url: `https://nutytales.com/checkout?payment=success&orderId=${encodeURIComponent(orderId || '')}`,
            callback_method: 'get',
          }),
        })
        const linkData = await linkRes.json()
        if (linkRes.ok && linkData?.short_url) {
          recoveryUrl = linkData.short_url
        }
      } catch (err: any) {
        console.warn('[WhatsApp Recovery] Payment link creation failed:', err?.message)
      }
    }

    const digits = String(customerPhone).replace(/\D/g, '')
    const e164 = digits.length === 10 ? `91${digits}` : digits
    if (e164.length < 10) {
      return NextResponse.json(
        { success: false, error: 'Invalid recipient phone' },
        { status: 400 }
      )
    }

    const itemLabel =
      Array.isArray(itemNames) && itemNames.length > 0
        ? itemNames[0]
        : 'your NutyTales order'
    const amountLabel =
      typeof amountInr === 'number' && amountInr > 0
        ? ` (₹${amountInr.toLocaleString('en-IN')})`
        : ''

    const text =
      `Hi ${customerName || 'there'}, your Nuty Tales order${amountLabel} for ${itemLabel} is ready for dispatch from Noida. ` +
      `Complete your 100% prepaid UPI payment securely here: ${recoveryUrl}`

    const provider = getWhatsAppProvider()
    const templateName = process.env.WHATSAPP_RECOVERY_TEMPLATE_NAME?.trim()

    const result = templateName
      ? await provider.sendTemplateMessage({
          to: e164,
          templateName,
          languageCode: 'en',
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: customerName || 'there' },
                { type: 'text', text: `${itemLabel}${amountLabel}` },
                { type: 'text', text: recoveryUrl },
              ],
            },
          ],
        })
      : await provider.sendTextMessage({
          to: e164,
          text,
        })

    return NextResponse.json({ success: result.success, recoveryUrl, result })
  } catch (err: any) {
    console.error('[WhatsApp Recovery] Error:', err?.message || err)
    return NextResponse.json(
      { success: false, error: err?.message || 'Recovery failed' },
      { status: 500 }
    )
  }
}
