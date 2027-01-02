import { PRODUCTS, Product } from '@/lib/products-data'
import { getSupabaseAdmin } from '@/lib/supabase'
import { syncShadowfaxShipment } from '@/lib/orders/shadowfax-sync'

export type BrandId = 'nutytales' | 'talentxcel' | 'chatr'

export interface CartItem {
  productId: string
  slug: string
  name: string
  variantLabel: string
  unitPrice: number
  quantity: number
}

export interface WhatsAppCartState {
  brand_id: BrandId
  phone: string
  language: 'en' | 'hi'
  items: CartItem[]
  checkout_step: 'browsing' | 'collect_name' | 'collect_address' | 'collect_pincode' | 'confirm_summary' | 'payment_pending'
  customer_name?: string
  delivery_address?: string
  pincode?: string
  last_order_id?: string
}

const FREE_SHIPPING_THRESHOLD = 1499
const STANDARD_SHIPPING_FEE = 99

export function getWelcomeMessage(lang: 'en' | 'hi' = 'en') {
  if (lang === 'hi') {
    return {
      text: `NutyTales में आपका स्वागत है! 🌿\n\nप्रीमियम खजूर, ड्राई फ्रूट्स, नट्स और हेल्दी स्नैक्स देखें।\n\nमैं आपका NutyTales शॉपिंग असिस्टेंट हूँ। आज आप क्या देखना चाहेंगे?`,
      buttons: [
        { id: 'menu_shop', title: 'उत्पाद देखें' },
        { id: 'menu_bestsellers', title: 'बेस्टसेलर्स' },
        { id: 'menu_track', title: 'ऑर्डर ट्रैक करें' },
      ],
    }
  }
  return {
    text: `Welcome to NutyTales!\n\nDiscover premium dates, dry fruits, nuts and healthy snacks.\n\nI'm your NutyTales shopping assistant. I can help you discover products, compare options, place orders and track deliveries.\n\nWhat would you like to explore today?`,
    buttons: [
      { id: 'menu_shop', title: 'Shop Products' },
      { id: 'menu_bestsellers', title: 'Bestsellers' },
      { id: 'menu_track', title: 'Track My Order' },
    ],
  }
}

export function searchLiveCatalogue(query: string, maxPrice?: number, limit = 8): Product[] {
  const q = query.toLowerCase().trim()
  const filtered = PRODUCTS.filter((p) => {
    if (p.stockStatus === 'OUT_OF_STOCK') return false
    // Never surface corporate/B2B gift SKUs inside retail WhatsApp search unless explicitly queried
    if (p.slug.startsWith('corporate-') && !q.includes('corporate')) return false
    const price = p.variants?.[0]?.retailPrice ?? p.retailPrice
    if (maxPrice !== undefined && price > maxPrice) return false
    if (!q) return true
    return (
      p.categorySlug.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.slug.toLowerCase().includes(q) ||
      p.tags?.some((t) => t.toLowerCase().includes(q)) ||
      p.shortDesc.toLowerCase().includes(q)
    )
  })

  if (!q) return filtered.slice(0, limit)

  // Score matches so exact category/name/slug products ALWAYS beat combo packs that mention them in shortDesc
  const score = (p: Product): number => {
    const cat = p.categorySlug.toLowerCase()
    const name = p.name.toLowerCase()
    const slug = p.slug.toLowerCase()
    if (cat === q || cat.startsWith(q)) return 0
    if (name.includes(q) || slug.includes(q)) return 1
    if (p.category.toLowerCase().includes(q)) return 2
    if (p.tags?.some((t) => t.toLowerCase().includes(q))) return 3
    return 4
  }

  return filtered
    .map((p, idx) => ({ p, s: score(p), idx }))
    .sort((a, b) => a.s - b.s || a.idx - b.idx)
    .map((x) => x.p)
    .slice(0, limit)
}

export function getWhatsAppImageUrl(product: Product, baseUrl = 'https://nutytales.com'): string {
  const candidates = [
    product.image,
    ...(product.images || []),
    product.sensory?.secondaryImage,
  ].filter(Boolean) as string[]
  // Meta WhatsApp Cloud API renders JPEG/PNG most reliably (WebP can be skipped on some clients)
  const preferred =
    candidates.find((url) => /\.(jpe?g|png)(\?|$)/i.test(url)) || candidates[0] || ''
  if (!preferred) return ''
  return preferred.startsWith('http') ? preferred : `${baseUrl}${preferred}`
}

export function getFeaturedCatalogue(): Product[] {
  const picks = [
    'signature-royale-box',
    'medjool-dates-premium',
    'royal-ajwa-dates-madinah',
    'w240-premium-cashews',
    'mamra-almonds-kashmiri-badam',
    'kashmiri-walnuts-in-shell',
    'iranian-pistachios-roasted-salted',
    'afghan-anjeer-wild-figs',
  ]
  const found = picks
    .map((slug) => PRODUCTS.find((p) => p.slug === slug && p.stockStatus !== 'OUT_OF_STOCK'))
    .filter(Boolean) as Product[]
  return found.length >= 6 ? found : searchLiveCatalogue('', undefined, 8)
}

export function calculateCartTotals(items: CartItem[]) {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  const shipping = subtotal === 0 || subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE
  const total = subtotal + shipping
  return { subtotal, shipping, total, freeShippingThreshold: FREE_SHIPPING_THRESHOLD }
}

export function isValidIndianPincode(pincode: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pincode.trim())
}

export async function getOrCreateCart(phone: string, brandId: BrandId = 'nutytales'): Promise<WhatsAppCartState> {
  const supabase = getSupabaseAdmin()
  if (supabase) {
    const { data } = await supabase
      .from('whatsapp_carts')
      .select('*')
      .eq('brand_id', brandId)
      .eq('phone', phone)
      .maybeSingle()

      if (data) {
      return {
        brand_id: brandId,
        phone,
        language: (data.language as 'en' | 'hi') || 'en',
        items: Array.isArray(data.items) ? data.items : [],
        checkout_step: data.checkout_step || 'browsing',
        customer_name: data.customer_name || undefined,
        delivery_address:
          typeof data.delivery_address === 'string'
            ? data.delivery_address
            : (data.delivery_address as { line1?: string } | null)?.line1 || undefined,
        pincode: data.pincode || undefined,
        last_order_id: data.last_order_id || undefined,
      }
    }
  }

  return {
    brand_id: brandId,
    phone,
    language: 'en',
    items: [],
    checkout_step: 'browsing',
  }
}

export async function saveCart(cart: WhatsAppCartState): Promise<void> {
  const supabase = getSupabaseAdmin()
  if (!supabase) return
  const { error } = await supabase.from('whatsapp_carts').upsert(
    {
      brand_id: cart.brand_id,
      phone: cart.phone,
      language: cart.language,
      items: cart.items,
      checkout_step: cart.checkout_step,
      customer_name: cart.customer_name ?? null,
      delivery_address: cart.delivery_address ? { line1: cart.delivery_address } : null,
      pincode: cart.pincode ?? null,
      last_order_id: cart.last_order_id ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'brand_id,phone' }
  )
  if (error) {
    console.error('[WhatsApp Cart] saveCart error:', error.message)
  }
}

export function formatCartSummary(cart: WhatsAppCartState): string {
  if (!cart.items.length) {
    return 'Your WhatsApp cart is currently empty. Reply *SHOP* to browse products with photos!'
  }
  const totals = calculateCartTotals(cart.items)
  const lines = cart.items.map(
    (item, idx) => `${idx + 1}. ${item.name} (${item.variantLabel}) × ${item.quantity} = ₹${item.unitPrice * item.quantity}`
  )
  return [
    '🛒 *Your NutyTales Cart*',
    ...lines,
    '',
    `Subtotal: ₹${totals.subtotal}`,
    `Delivery: ${totals.shipping === 0 ? 'FREE 🎉' : `₹${totals.shipping} (Free above ₹1,500)`}`,
    `*Total Payable: ₹${totals.total}*`,
  ].join('\n')
}

export async function createWhatsAppOrderAndPaymentLink(cart: WhatsAppCartState): Promise<{
  success: boolean
  orderNumber?: string
  paymentUrl?: string
  total?: number
  error?: string
}> {
  const supabase = getSupabaseAdmin()
  if (!supabase) return { success: false, error: 'Database unavailable' }
  if (!cart.items.length) return { success: false, error: 'Cart is empty' }

  const totals = calculateCartTotals(cart.items)
  const suffix = Math.floor(100000 + Math.random() * 900000)
  const orderNumber = `NT-WA-${new Date().getFullYear()}-${suffix}`

  const { data: order, error: insertErr } = await supabase
    .from('store_orders')
    .insert({
      order_number: orderNumber,
      customer_name: cart.customer_name || 'WhatsApp Customer',
      customer_phone: cart.phone,
      customer_email: `${cart.phone.replace(/\D/g, '')}@whatsapp.nutytales.com`,
      shipping_address: {
        address_line1: cart.delivery_address || '',
        pincode: cart.pincode || '',
        country: 'IN',
        source: 'whatsapp_commerce_os',
      },
      subtotal: totals.subtotal,
      discount_amount: 0,
      shipping_amount: totals.shipping,
      tax_amount: 0,
      total_amount: totals.total,
      currency: 'INR',
      payment_method: 'razorpay_link',
      payment_status: 'pending',
      order_status: 'pending',
      fulfillment_status: 'unfulfilled',
    })
    .select('id, order_number')
    .maybeSingle()

  if (insertErr || !order) {
    return { success: false, error: insertErr?.message || 'Could not create order' }
  }

  // Create order line items
  await supabase.from('store_order_items').insert(
    cart.items.map((item) => ({
      order_id: order.id,
      product_id: item.productId,
      product_name: item.name,
      variant_label: item.variantLabel,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      total_price: item.unitPrice * item.quantity,
    }))
  )

  const keyId = process.env.RAZORPAY_KEY_ID?.trim()
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim()
  if (!keyId || !keySecret) {
    return {
      success: false,
      orderNumber,
      total: totals.total,
      error: 'Razorpay credentials not configured',
    }
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
  const rzpRes = await fetch('https://api.razorpay.com/v1/payment_links', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(totals.total * 100),
      currency: 'INR',
      accept_partial: false,
      reference_id: orderNumber,
      description: `NutyTales WhatsApp Order ${orderNumber}`,
      customer: {
        name: cart.customer_name || 'NutyTales Customer',
        contact: cart.phone,
      },
      notify: { sms: false, email: false },
      reminder_enable: false,
      notes: {
        order_number: orderNumber,
        channel: 'whatsapp_commerce_os',
      },
    }),
  })

  if (!rzpRes.ok) {
    return {
      success: true,
      orderNumber,
      total: totals.total,
      error: `Razorpay payment link HTTP ${rzpRes.status}`,
    }
  }

  const linkData = (await rzpRes.json()) as { short_url?: string }
  return {
    success: true,
    orderNumber,
    total: totals.total,
    paymentUrl: linkData.short_url,
  }
}

export async function lookupOrderForWhatsApp(params: {
  orderNumber?: string
  phone?: string
}): Promise<string> {
  const supabase = getSupabaseAdmin()
  if (!supabase) {
    return 'Tracking service is temporarily unavailable. Please try again in a moment.'
  }

  let order: any = null
  if (params.orderNumber) {
    const { data } = await supabase
      .from('store_orders')
      .select('id, order_number, order_status, payment_status, fulfillment_status, total_amount, created_at')
      .ilike('order_number', params.orderNumber.trim())
      .maybeSingle()
    order = data
  } else if (params.phone) {
    const last10 = params.phone.replace(/\D/g, '').slice(-10)
    if (last10.length === 10) {
      const { data } = await supabase
        .from('store_orders')
        .select('id, order_number, order_status, payment_status, fulfillment_status, total_amount, created_at, customer_phone')
        .ilike('customer_phone', `%${last10}`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      order = data
    }
  }

  if (!order) {
    return `No order found yet. Please reply with your Order ID (example: NT-ORD-2026-662131) and I'll fetch your live delivery status right here!`
  }

  const { data: shipment } = await supabase
    .from('order_shipments')
    .select('id, order_id, courier_name, courier_slug, tracking_number, shipment_status, last_synced_at')
    .eq('order_id', order.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  let liveStatus = shipment?.shipment_status || order.order_status || 'confirmed'
  let awbLine = shipment?.tracking_number ? `\n🚚 Courier: ${shipment.courier_name || 'Shadowfax'}\n🔖 AWB: ${shipment.tracking_number}` : ''

  if (shipment?.id && shipment?.tracking_number && String(shipment.courier_name || '').toLowerCase().includes('shadowfax')) {
    try {
      const sync = await syncShadowfaxShipment(supabase, shipment as any)
      if (sync?.latestStatus) liveStatus = sync.latestStatus
    } catch {
      // Keep last known status
    }
  }

  const statusLower = String(liveStatus || '').toLowerCase()
  const displayPayment =
    order.payment_status === 'paid' || ['shipped', 'dispatched', 'out_for_delivery', 'delivered'].includes(statusLower)
      ? 'Paid'
      : order.payment_status || 'Pending'

  return [
    `📦 *Order ${order.order_number}*`,
    `💰 Total: ₹${order.total_amount} (${displayPayment})`,
    `📍 Status: *${String(liveStatus).replace(/_/g, ' ').toUpperCase()}*${awbLine}`,
    `\nReply with another Order ID or *Hi* to continue shopping.`,
  ].join('\n')
}
