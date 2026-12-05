export interface Coupon {
  code: string
  title: string
  description: string
  discountType: 'percentage' | 'fixed' | 'shipping'
  discountValue: number // 10 = 10% or 200 = ₹200
  minOrderValue: number
  badge: string
  categoryScope?: string
  expiresIn?: string
}

export const DYNAMIC_COUPONS: Coupon[] = [
  {
    code: 'NUTY05',
    title: '5% OFF B2C Welcome Perk',
    description: 'Flat 5% off on all B2C retail harvest packs (not valid on wholesale)',
    discountType: 'percentage',
    discountValue: 5,
    minOrderValue: 0,
    badge: 'B2C WELCOME',
    categoryScope: 'all',
  },
  {
    code: 'NUTY10',
    title: '10% OFF Orders ₹2,500+',
    description: 'Flat 10% off on B2C retail orders above ₹2,500 (not valid on wholesale)',
    discountType: 'percentage',
    discountValue: 10,
    minOrderValue: 2500,
    badge: 'MOST POPULAR',
    categoryScope: 'all',
  },
  {
    code: 'NUTY15',
    title: '15% OFF Orders ₹5,000+',
    description: 'Flat 15% off on B2C retail orders above ₹5,000 (not valid on wholesale)',
    discountType: 'percentage',
    discountValue: 15,
    minOrderValue: 5000,
    badge: 'HIGH VALUE',
    categoryScope: 'all',
  },
  {
    code: 'FREESHIP',
    title: 'Free Express Air Courier',
    description: 'Zero shipping charge across all pan-India pin codes',
    discountType: 'shipping',
    discountValue: 0,
    minOrderValue: 499,
    badge: 'ZERO FREIGHT',
  },
]

export function calculateDiscount(
  subtotal: number,
  couponCode: string | null,
  isWholesale = false
): number {
  if (!couponCode || isWholesale) return 0
  const coupon = DYNAMIC_COUPONS.find((c) => c.code.toUpperCase() === couponCode.toUpperCase())
  if (!coupon) return 0
  if (subtotal < coupon.minOrderValue) return 0

  if (coupon.discountType === 'percentage') {
    return Math.round((subtotal * coupon.discountValue) / 100)
  }
  if (coupon.discountType === 'fixed') {
    return Math.min(subtotal, coupon.discountValue)
  }
  return 0
}
