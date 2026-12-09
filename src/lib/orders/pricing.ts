import { PRODUCTS } from '@/lib/products-data'
import { calculateDiscount } from '@/lib/coupons'

export interface CheckoutItemInput {
  productId?: string
  id?: string
  slug?: string
  sizeLabel?: string
  variant?: string
  quantity: number
}

export interface NormalizedOrderItem {
  productId: string
  slug: string
  name: string
  sizeLabel: string
  quantity: number
  unitPrice: number
  totalPrice: number
}

export interface AuthoritativePricingResult {
  subtotal: number
  discount: number
  shipping: number
  totalInr: number
  totalPaise: number
  normalizedItems: NormalizedOrderItem[]
}

export function calculateAuthoritativeOrderTotal(
  items: CheckoutItemInput[],
  couponCode?: string | null
): AuthoritativePricingResult {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('At least one valid cart item is required.')
  }

  let subtotal = 0
  const normalizedItems: NormalizedOrderItem[] = []

  for (const item of items) {
    const qty = Number(item.quantity)
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
      throw new Error(`Invalid quantity for item: ${item.slug || item.productId || 'unknown'}`)
    }

    const key = item.productId || item.id || item.slug
    const product = PRODUCTS.find((p) => p.id === key || p.slug === key)
    if (!product) {
      throw new Error(`Unknown product: ${String(key)}`)
    }

    if (product.stockStatus === 'OUT_OF_STOCK') {
      throw new Error(`Product out of stock: ${product.name}`)
    }

    const variantLabel = (item.sizeLabel || item.variant || '').toLowerCase().trim()
    const matchedVariant = variantLabel
      ? product.variants?.find((v) => v.label.toLowerCase().trim() === variantLabel)
      : undefined

    const unitPrice = matchedVariant ? matchedVariant.retailPrice : product.retailPrice
    const totalPrice = unitPrice * qty
    subtotal += totalPrice

    normalizedItems.push({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      sizeLabel: matchedVariant ? matchedVariant.label : item.sizeLabel || 'Standard',
      quantity: qty,
      unitPrice,
      totalPrice,
    })
  }

  const discount = couponCode ? calculateDiscount(subtotal, couponCode) : 0
  const shipping = calculateShipping(subtotal, couponCode, normalizedItems)
  const totalInr = Math.max(1, subtotal - discount + shipping)

  return {
    subtotal,
    discount,
    shipping,
    totalInr,
    totalPaise: Math.round(totalInr * 100),
    normalizedItems,
  }
}

export function calculateShipping(
  subtotal: number,
  couponCode?: string | null,
  items?: Array<{ productId?: string; id?: string }>
): number {
  if (subtotal <= 0) return 0
  if (items && items.length > 0 && items.every((i) => (i.productId || i.id) === 'nt-admin-test-10')) {
    return 0
  }
  if (subtotal >= 1500) return 0
  if (couponCode && couponCode.toUpperCase().trim() === 'FREESHIP' && subtotal >= 499) {
    return 0
  }
  return 99
}
