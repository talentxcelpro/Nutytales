export interface OrderEmailItem {
  name: string
  sizeLabel?: string
  quantity: number
  price: number
}

export interface OrderEmailPayload {
  orderId: string
  customerName: string
  totalInr: number
  items?: OrderEmailItem[]
  shippingAddress?: string
  courier?: string
  awb?: string
  trackingUrl?: string
}

function wrapHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background-color:#FAF6EE;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#17233B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF6EE;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #EAE3D5;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#17233B;padding:18px 24px;text-align:left;">
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:12px;">
                    <div style="background-color:#FAF6EE;padding:4px;border-radius:10px;border:1px solid #C9A45C;display:inline-block;">
                      <img src="https://nutytales.com/icon.png" alt="Nuty Tales" width="36" height="36" style="display:block;border-radius:6px;" />
                    </div>
                  </td>
                  <td style="vertical-align:middle;">
                    <span style="font-size:19px;font-weight:700;color:#FAF6EE;letter-spacing:0.5px;">Nuty Tales</span>
                    <span style="display:block;font-size:11px;color:#C9A45C;margin-top:2px;">Single-Origin Dry Fruits, Saffron &amp; Gourmet Harvest</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background-color:#0F1828;padding:8px 16px;text-align:center;font-size:11px;color:#FAF6EE;border-top:1px solid #233354;">
              <span style="color:#C9A45C;font-weight:700;">Free Air Shipping ₹1,500+</span> &nbsp;✦&nbsp;
              <span>Mithila Jumbo Makhana: <strong style="color:#C9A45C;">₹1,699/kg</strong></span> &nbsp;✦&nbsp;
              <span>✓ 100% Certified Single-Origin Harvests</span>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;font-size:14px;line-height:1.6;color:#292524;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 24px;background-color:#FAF5ED;border-top:1px solid #EAE3D5;">
              <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#17233B;">Curate Your Next Monthly Harvest Box</p>
              <p style="margin:0;font-size:12px;color:#57534E;">
                Pick Any 4 Half-Kg Packs for <strong>₹2,199</strong> (Free Air Shipping + Free NutyTales Card) →
                <a href="https://nutytales.com/#harvest-box" style="color:#176B68;font-weight:700;text-decoration:none;">Build Your Box</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#FAF6EE;padding:16px 24px;border-top:1px solid #EAE3D5;font-size:11px;color:#78716C;text-align:center;">
              Nuty Tales Foods &amp; Crafts · Sector 128, Noida 201304 · FSSAI Lic. #22724441000048<br/>
              Need help? Reply to this email or visit <a href="https://nutytales.com/orders/track" style="color:#176B68;">nutytales.com/orders/track</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

export function orderConfirmationTemplate(p: OrderEmailPayload) {
  const itemsHtml = (p.items || [])
    .map(
      (i) =>
        `<li>${i.quantity} × <strong>${i.name}</strong>${i.sizeLabel ? ` (${i.sizeLabel})` : ''} — ₹${i.price.toLocaleString('en-IN')}</li>`
    )
    .join('')
  const itemsText = (p.items || [])
    .map((i) => `- ${i.quantity} x ${i.name}${i.sizeLabel ? ` (${i.sizeLabel})` : ''}: Rs.${i.price}`)
    .join('\n')

  const subject = `Order Received #${p.orderId} — Nuty Tales`
  const html = wrapHtml(
    subject,
    `<p>Hi ${p.customerName || 'there'},</p>
     <p>Thank you for choosing <strong>Nuty Tales</strong>. We have received your order <strong>#${p.orderId}</strong>.</p>
     ${itemsHtml ? `<ul style="padding-left:18px;margin:12px 0;">${itemsHtml}</ul>` : ''}
     <p><strong>Total:</strong> ₹${p.totalInr.toLocaleString('en-IN')}</p>
     ${p.shippingAddress ? `<p><strong>Delivery Address:</strong><br/>${p.shippingAddress}</p>` : ''}
     <p>You can track your order anytime at <a href="https://nutytales.com/orders/track" style="color:#176B68;font-weight:600;">nutytales.com/orders/track</a>.</p>`
  )
  const text = `Hi ${p.customerName || 'there'},\n\nThank you for choosing Nuty Tales. We have received your order #${p.orderId}.\n${itemsText ? `\n${itemsText}\n` : ''}\nTotal: Rs.${p.totalInr}\n${p.shippingAddress ? `Delivery Address: ${p.shippingAddress}\n` : ''}Track your order: https://nutytales.com/orders/track`
  return { subject, html, text }
}

export function paymentConfirmationTemplate(p: OrderEmailPayload) {
  const subject = `Payment Confirmed for Order #${p.orderId} — Nuty Tales`
  const html = wrapHtml(
    subject,
    `<p>Hi ${p.customerName || 'there'},</p>
     <p>Your payment of <strong>₹${p.totalInr.toLocaleString('en-IN')}</strong> for order <strong>#${p.orderId}</strong> is confirmed.</p>
     <p>Our Noida harvest team is now preparing your nitrogen-sealed pack for dispatch.</p>`
  )
  const text = `Hi ${p.customerName || 'there'},\n\nYour payment of Rs.${p.totalInr} for order #${p.orderId} is confirmed. Our team is preparing your order for dispatch.`
  return { subject, html, text }
}

export function orderProcessingTemplate(p: OrderEmailPayload) {
  const subject = `Preparing Your Harvest #${p.orderId} — Nuty Tales`
  const html = wrapHtml(
    subject,
    `<p>Hi ${p.customerName || 'there'},</p>
     <p>Your order <strong>#${p.orderId}</strong> is currently being freshly packed and quality-checked at our Noida hub.</p>`
  )
  const text = `Hi ${p.customerName || 'there'},\n\nYour order #${p.orderId} is currently being freshly packed at our Noida hub.`
  return { subject, html, text }
}

export function shippingConfirmationTemplate(p: OrderEmailPayload) {
  const subject = `Dispatched! Order #${p.orderId} is on the way — Nuty Tales`
  const trackLine = p.awb
    ? `<p><strong>Courier:</strong> ${p.courier || 'Express Air'}<br/><strong>AWB / Tracking:</strong> ${p.awb}</p>`
    : ''
  const html = wrapHtml(
    subject,
    `<p>Hi ${p.customerName || 'there'},</p>
     <p>Great news—your Nuty Tales order <strong>#${p.orderId}</strong> has been dispatched!</p>
     ${trackLine}
     <p><a href="${p.trackingUrl || 'https://nutytales.com/orders/track'}" style="display:inline-block;padding:10px 18px;background-color:#17233B;color:#FFFFFF;text-decoration:none;border-radius:6px;font-weight:600;">Track Shipment</a></p>`
  )
  const text = `Hi ${p.customerName || 'there'},\n\nYour Nuty Tales order #${p.orderId} has been dispatched!${p.awb ? `\nCourier: ${p.courier || 'Express Air'}\nAWB: ${p.awb}` : ''}\nTrack: ${p.trackingUrl || 'https://nutytales.com/orders/track'}`
  return { subject, html, text }
}

export function deliveryNotificationTemplate(p: OrderEmailPayload) {
  const subject = `Delivered: Order #${p.orderId} — Nuty Tales`
  const html = wrapHtml(
    subject,
    `<p>Hi ${p.customerName || 'there'},</p>
     <p>Your Nuty Tales order <strong>#${p.orderId}</strong> has been delivered. We hope you enjoy the freshness of this harvest!</p>`
  )
  const text = `Hi ${p.customerName || 'there'},\n\nYour Nuty Tales order #${p.orderId} has been delivered. Enjoy!`
  return { subject, html, text }
}

export function cancellationRefundTemplate(p: OrderEmailPayload) {
  const subject = `Order #${p.orderId} Cancelled — Nuty Tales`
  const html = wrapHtml(
    subject,
    `<p>Hi ${p.customerName || 'there'},</p>
     <p>Your order <strong>#${p.orderId}</strong> has been cancelled. If you paid online, your refund of <strong>₹${p.totalInr.toLocaleString('en-IN')}</strong> will be processed to your original payment method within 5–7 business days.</p>`
  )
  const text = `Hi ${p.customerName || 'there'},\n\nYour order #${p.orderId} has been cancelled. Any online payment (Rs.${p.totalInr}) will be refunded within 5-7 business days.`
  return { subject, html, text }
}

export function feedbackRequestTemplate(p: OrderEmailPayload) {
  const subject = `How was your Nuty Tales harvest? (#${p.orderId})`
  const html = wrapHtml(
    subject,
    `<p>Hi ${p.customerName || 'there'},</p>
     <p>We hope you're enjoying your recent Nuty Tales order (<strong>#${p.orderId}</strong>).</p>
     <p>Could you take 30 seconds to reply to this email and let us know how the freshness, packaging, and taste were? Your feedback helps us improve every harvest.</p>
     <p>Warm regards,<br/>Team Nuty Tales</p>`
  )
  const text = `Hi ${p.customerName || 'there'},\n\nWe hope you're enjoying your Nuty Tales order (#${p.orderId}). Reply to let us know how the freshness and packaging were!\n\nWarm regards,\nTeam Nuty Tales`
  return { subject, html, text }
}
