import { PRODUCTS, Product } from '@/lib/products-data'
import { getSupabaseAdmin } from '@/lib/supabase'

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

export function searchLiveCatalogue(query: string, maxPrice?: number): Product[] {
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
  }).slice(0, 5)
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
