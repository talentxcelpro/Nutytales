export interface CartItem {
  productId: string
  name: string
  slug: string
  mode?: 'retail' | 'wholesale'
  sizeLabel?: string
  unitPrice?: number
  quantity: number
  totalPrice?: number
  price?: number
  formattedPrice?: string
  currency?: string
  variant?: string
  image?: string
  region?: string
}

export function getCartItemKey(item: CartItem & { id?: string }): string {
  const pid = item.productId || item.id || item.slug || 'item'
  const variantKey = (item.sizeLabel || item.variant || 'standard').trim().toLowerCase()
  const modeKey = item.mode || 'retail'
  return `${pid}::${variantKey}::${modeKey}`
}

export function consolidateCart(items: CartItem[]): CartItem[] {
  const map = new Map<string, CartItem>()
  for (const raw of items) {
    if (!raw) continue
    const pid = raw.productId || (raw as unknown as { id?: string }).id || raw.slug
    if (!pid) continue
    const qty = Math.max(1, Number(raw.quantity) || 1)
    const unit = raw.unitPrice ?? raw.price ?? 0
    const key = getCartItemKey({ ...raw, productId: pid })
    const existing = map.get(key)
    if (existing) {
      const nextQty = existing.quantity + qty
      map.set(key, {
        ...existing,
        quantity: nextQty,
        totalPrice: unit * nextQty,
      })
    } else {
      map.set(key, {
        ...raw,
        quantity: qty,
        unitPrice: unit,
        totalPrice: unit * qty,
      })
    }
  }
  return Array.from(map.values())
}
