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

const FREE_SHIPPING_THRESHOLD = 1500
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
  return PRODUCTS.filter((p) => {
    if (p.stockStatus === 'OUT_OF_STOCK') return false
    const price = p.variants?.[0]?.retailPrice ?? p.retailPrice
    if (maxPrice !== undefined && price > maxPrice) return false
    if (!q) return true
    return (
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.shortDesc.toLowerCase().includes(q) ||
      p.tags?.some((t) => t.toLowerCase().includes(q))
    )
  }).slice(0, limit)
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
        delivery_address: typeof data.delivery_address === 'string' ? data.delivery_address : undefined,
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
  await supabase.from('whatsapp_carts').upsert(
    {
      brand_id: cart.brand_id,
      phone: cart.phone,
      language: cart.language,
      items: cart.items,
      checkout_step: cart.checkout_step,
      customer_name: cart.customer_name ?? null,
      delivery_address: cart.delivery_address ?? null,
      pincode: cart.pincode ?? null,
      last_order_id: cart.last_order_id ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'brand_id,phone' }
  )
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

  return [
    `📦 *Order ${order.order_number}*`,
    `💰 Total: ₹${order.total_amount} (${order.payment_status})`,
    `📍 Status: *${String(liveStatus).replace(/_/g, ' ').toUpperCase()}*${awbLine}`,
    `\nReply with another Order ID or *Hi* to continue shopping.`,
  ].join('\n')
}
