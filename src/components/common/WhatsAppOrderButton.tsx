'use client'

interface WhatsAppOrderButtonProps {
  productName: string
  price?: number | string
  failedOrderId?: string | null
  className?: string
  label?: string
}

export function buildWhatsAppCodUrl({
  productName,
  price,
  failedOrderId,
}: {
  productName: string
  price?: number | string
  failedOrderId?: string | null
}) {
  const phone = '919717161809'
  const text = failedOrderId
    ? `Hi Nuty Tales, my payment failed for ${productName} (Order/Payment ID: ${failedOrderId}). Please confirm COD/UPI.`
    : `Hi Nuty Tales, I want to order ${productName}${price ? ` (₹${price})` : ''} via COD/UPI.`

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
}

export default function WhatsAppOrderButton({
  productName,
  price,
  failedOrderId,
  className = '',
  label = 'Order via WhatsApp (Prepaid UPI)',
}: WhatsAppOrderButtonProps) {
  const href = buildWhatsAppCodUrl({ productName, price, failedOrderId })

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#25D366] bg-[#25D366]/10 px-4 py-3 text-sm font-semibold text-[#128C7E] hover:bg-[#25D366]/20 transition ${className}`}
    >
      <span>💬</span>
      <span>{label}</span>
    </a>
  )
}
