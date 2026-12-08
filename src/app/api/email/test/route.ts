import { NextRequest, NextResponse } from 'next/server'
import { sendTransactionalEmail } from '@/lib/email/emailService'
import { orderConfirmationTemplate } from '@/lib/email/emailTemplates'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const to = req.nextUrl.searchParams.get('to') || 'talenxcelservices@gmail.com'
  const tpl = orderConfirmationTemplate({
    orderId: 'NT-TEST-2026',
    customerName: 'Arshid (Test)',
    totalInr: 1950,
    items: [
      {
        name: 'Office Goers Daily Nutrition Pack (30 Days)',
        sizeLabel: '30 Days Monthly Pack',
        quantity: 1,
        price: 1950,
      },
    ],
    shippingAddress: 'Sector 128, Noida, Uttar Pradesh 201304',
  })

  const result = await sendTransactionalEmail({
    to,
    ...tpl,
  })

  return NextResponse.json({
    ok: result.sent,
    to,
    result,
  })
}
