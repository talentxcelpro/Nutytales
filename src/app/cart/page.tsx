'use client'

import { useState, useEffect } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { calculateDiscount, DYNAMIC_COUPONS } from '@/lib/coupons'
import { calculateShipping } from '@/lib/orders/pricing'
import { consolidateCart, CartItem } from '@/lib/cart-utils'

export default function CartPage() {
  const [cart, setCart] = useState<CartItem[]>([])
  const [savedForLater, setSavedForLater] = useState<CartItem[]>([])
  const [isLoaded, setIsLoaded] = useState(false)
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null)
  const [couponInput, setCouponInput] = useState('')
  const [couponMsg, setCouponMsg] = useState('')

  useEffect(() => {
    try {
      const stored = localStorage.getItem('nt_cart')
      if (stored) {
        const parsed = JSON.parse(stored)
        const consolidated = consolidateCart(Array.isArray(parsed) ? parsed : [])
        setCart(consolidated)
        localStorage.setItem('nt_cart', JSON.stringify(consolidated))
      }
      const storedSaved = localStorage.getItem('nt_saved_for_later')
      if (storedSaved) {
        const parsedSaved = JSON.parse(storedSaved)
        if (Array.isArray(parsedSaved)) setSavedForLater(parsedSaved)
      }
      const storedCoupon = localStorage.getItem('nt_applied_coupon')
      if (storedCoupon) setAppliedCoupon(storedCoupon)
    } catch {
      // fallback
    }
    setIsLoaded(true)
  }, [])

  const updateCart = (newCart: CartItem[]) => {
    const consolidated = consolidateCart(newCart)
    setCart(consolidated)
    try {
      localStorage.setItem('nt_cart', JSON.stringify(consolidated))
      window.dispatchEvent(new Event('nt_cart_updated'))
    } catch {}
  }

  const updateSaved = (newSaved: CartItem[]) => {
    setSavedForLater(newSaved)
    try {
      localStorage.setItem('nt_saved_for_later', JSON.stringify(newSaved))
    } catch {}
  }

  const handleApplyCoupon = (code: string) => {
    const clean = code.trim().toUpperCase()
    const valid = DYNAMIC_COUPONS.find((c) => c.code === clean)
    if (valid) {
      localStorage.setItem('nt_applied_coupon', clean)
      setAppliedCoupon(clean)
      setCouponMsg(`✓ ${clean} applied`)
      window.dispatchEvent(new Event('nt_coupon_applied'))
      setTimeout(() => setCouponMsg(''), 2500)
    } else {
      setCouponMsg('Invalid coupon code')
      setTimeout(() => setCouponMsg(''), 2500)
    }
  }

  const handleRemoveCoupon = () => {
    localStorage.removeItem('nt_applied_coupon')
    setAppliedCoupon(null)
    setCouponMsg('Coupon removed')
    window.dispatchEvent(new Event('nt_coupon_applied'))
    setTimeout(() => setCouponMsg(''), 2000)
  }

  const handleQuantityChange = (index: number, newQty: number) => {
    if (newQty <= 0) {
      handleRemove(index)
      return
    }
    const updated = [...cart]
    updated[index].quantity = newQty
    const unitPrice = updated[index].unitPrice ?? updated[index].price ?? 0
    updated[index].totalPrice = unitPrice * newQty
    updateCart(updated)
  }

  const handleRemove = (index: number) => {
    updateCart(cart.filter((_, i) => i !== index))
  }

  const handleSaveForLater = (index: number) => {
    const item = cart[index]
    if (!item) return
    updateCart(cart.filter((_, i) => i !== index))
    updateSaved(consolidateCart([...savedForLater, item]))
  }

  const handleMoveToCart = (index: number) => {
    const item = savedForLater[index]
    if (!item) return
    updateSaved(savedForLater.filter((_, i) => i !== index))
    updateCart([...cart, item])
  }

  const handleRemoveSaved = (index: number) => {
    updateSaved(savedForLater.filter((_, i) => i !== index))
  }

  const totalItemsCount = cart.reduce((sum, item) => sum + (item.quantity || 1), 0)
  const subtotal = cart.reduce(
    (sum, item) => sum + (item.totalPrice ?? (item.unitPrice ?? item.price ?? 0) * item.quantity),
    0
  )
  const hasWholesaleItems = cart.some((i) => i.mode === 'wholesale')
  const discount = calculateDiscount(subtotal, appliedCoupon, hasWholesaleItems)
  const shipping = calculateShipping(subtotal - discount, appliedCoupon === 'FREESHIP')
  const finalPayable = Math.max(0, subtotal - discount + shipping)

  if (!isLoaded) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 space-y-4">
        <div className="h-7 w-48 bg-stone-200 animate-pulse rounded" />
        <div className="h-28 bg-stone-100 animate-pulse rounded-lg" />
        <div className="h-28 bg-stone-100 animate-pulse rounded-lg" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F5F5F4] pb-24 sm:pb-12">
      {/* Compact Header */}
      <div className="bg-white border-b border-stone-200">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-stone-900">
              Shopping Basket
            </h1>
            <p className="text-xs text-stone-500">
              {totalItemsCount} {totalItemsCount === 1 ? 'item' : 'items'}
            </p>
          </div>
          <Link href="/shop" className="text-xs font-semibold text-[#176B68] hover:underline">
            Continue Shopping
          </Link>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Basket Items */}
        <div className="lg:col-span-8 space-y-4">
          {cart.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-lg p-8 text-center space-y-3">
              <p className="text-base font-semibold text-stone-900">Your NutyTales Basket is empty</p>
              <p className="text-xs text-stone-500 max-w-sm mx-auto">
                Add single-origin dry fruits, saffron, or daily nutrition packs to get started.
              </p>
              <Link
                href="/shop"
                className="inline-block mt-2 px-5 py-2.5 bg-[#17233B] text-white text-xs font-bold rounded-lg hover:bg-black transition"
              >
                Explore Harvests
              </Link>
            </div>
          ) : (
            <div className="bg-white border border-stone-200 rounded-lg divide-y divide-stone-200">
              {cart.map((item, idx) => {
                const unitPrice = item.unitPrice ?? item.price ?? 0
                const lineTotal = item.totalPrice ?? unitPrice * item.quantity
                return (
                  <div key={`${item.productId}-${item.sizeLabel || idx}`} className="p-4 flex gap-3.5">
                    <Link
                      href={`/shop/${item.slug}`}
                      className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 bg-stone-50 border border-stone-200 rounded-md overflow-hidden"
                    >
                      <Image
                        src={item.image || '/images/almonds-pouch-250g.webp'}
                        alt={item.name}
                        fill
                        sizes="96px"
                        className="object-contain p-1.5"
                      />
                    </Link>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/shop/${item.slug}`}
                            className="text-sm font-semibold text-stone-900 hover:text-[#176B68] line-clamp-2"
                          >
                            {item.name}
                          </Link>
                          <span className="text-sm font-bold text-stone-900 shrink-0">
                            ₹{lineTotal.toLocaleString('en-IN')}
                          </span>
                        </div>
                        <p className="text-xs text-stone-500 mt-0.5">
                          Pack: <span className="font-medium text-stone-700">{item.sizeLabel || item.variant || 'Standard'}</span>
                          {' · '}₹{unitPrice.toLocaleString('en-IN')} each
                        </p>
                        <p className="text-[11px] font-medium text-emerald-700 mt-0.5">
                          In stock · Dispatches from Noida HQ
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 mt-3">
                        {/* Amazon-style Quantity Stepper */}
                        <div className="inline-flex items-center border border-stone-300 rounded-md bg-stone-50">
                          <button
                            type="button"
                            onClick={() => handleQuantityChange(idx, item.quantity - 1)}
                            aria-label="Decrease quantity"
                            className="px-2.5 py-1 text-sm font-bold text-stone-700 hover:bg-stone-200 cursor-pointer"
                          >
                            −
                          </button>
                          <span className="px-3 py-1 text-xs font-bold text-stone-900 bg-white border-x border-stone-300">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQuantityChange(idx, item.quantity + 1)}
                            aria-label="Increase quantity"
                            className="px-2.5 py-1 text-sm font-bold text-stone-700 hover:bg-stone-200 cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemove(idx)}
                          className="text-xs font-medium text-stone-600 hover:text-red-600 cursor-pointer"
                        >
                          Delete
                        </button>
                        <span className="text-stone-300">|</span>
                        <button
                          type="button"
                          onClick={() => handleSaveForLater(idx)}
                          className="text-xs font-medium text-[#176B68] hover:underline cursor-pointer"
                        >
                          Save for later
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Saved for Later */}
          {savedForLater.length > 0 && (
            <div className="bg-white border border-stone-200 rounded-lg divide-y divide-stone-200">
              <div className="px-4 py-3 bg-stone-50">
                <h2 className="text-sm font-bold text-stone-900">
                  Saved for later ({savedForLater.length})
                </h2>
              </div>
              {savedForLater.map((item, idx) => (
                <div key={`saved-${item.productId}-${idx}`} className="p-4 flex items-center gap-3.5">
                  <div className="relative w-16 h-16 shrink-0 bg-stone-50 border border-stone-200 rounded-md overflow-hidden">
                    <Image
                      src={item.image || '/images/almonds-pouch-250g.webp'}
                      alt={item.name}
                      fill
                      sizes="64px"
                      className="object-contain p-1"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-stone-900 truncate">{item.name}</p>
                    <p className="text-[11px] text-stone-500">
                      {item.sizeLabel || 'Standard'} · ₹{(item.unitPrice ?? item.price ?? 0).toLocaleString('en-IN')}
                    </p>
                    <div className="flex items-center gap-3 mt-1.5">
                      <button
                        type="button"
                        onClick={() => handleMoveToCart(idx)}
                        className="text-xs font-semibold text-[#176B68] hover:underline cursor-pointer"
                      >
                        Move to Basket
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveSaved(idx)}
                        className="text-xs text-stone-500 hover:text-red-600 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Order Summary & Coupon */}
        {cart.length > 0 && (
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
              <h2 className="text-sm font-bold text-stone-900 border-b border-stone-200 pb-2">
                Order Summary
              </h2>

              <div className="space-y-1.5 text-xs text-stone-700">
                <div className="flex justify-between">
                  <span>Items ({totalItemsCount}):</span>
                  <span>₹{subtotal.toLocaleString('en-IN')}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Discount ({appliedCoupon}):</span>
                    <span>−₹{discount.toLocaleString('en-IN')}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Shipping:</span>
                  <span>{shipping === 0 ? 'FREE' : `₹${shipping}`}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-stone-900 border-t border-stone-200 pt-2 mt-2">
                  <span>Order Total:</span>
                  <span>₹{finalPayable.toLocaleString('en-IN')}</span>
                </div>
              </div>

              {/* Coupon Input */}
              <div className="pt-2 border-t border-stone-100 space-y-2">
                {appliedCoupon ? (
                  <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-md px-3 py-1.5 text-xs">
                    <span className="font-semibold text-emerald-900">✓ {appliedCoupon} applied</span>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-stone-600 hover:text-red-600 font-medium cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="Promo code (e.g. NUTY05)"
                      className="flex-1 border border-stone-300 rounded-md px-2.5 py-1.5 text-xs focus:outline-none focus:border-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyCoupon(couponInput)}
                      className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-300 rounded-md text-xs font-semibold text-stone-800 cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                )}
                {couponMsg && <p className="text-[11px] text-emerald-700 font-medium">{couponMsg}</p>}
              </div>

              <Link
                href="/checkout"
                className="hidden sm:block w-full py-3 bg-[#17233B] hover:bg-black text-white text-center text-xs font-bold uppercase tracking-wider rounded-lg transition"
              >
                Proceed to Checkout ({totalItemsCount} {totalItemsCount === 1 ? 'item' : 'items'})
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Mobile Checkout Bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-stone-200 px-4 py-3 flex items-center justify-between gap-3 sm:hidden shadow-lg">
          <div>
            <p className="text-[11px] text-stone-500">Order Total ({totalItemsCount} items)</p>
            <p className="text-base font-bold text-stone-900">₹{finalPayable.toLocaleString('en-IN')}</p>
          </div>
          <Link
            href="/checkout"
            className="px-5 py-3 bg-[#17233B] text-white text-xs font-bold uppercase tracking-wider rounded-lg"
          >
            Proceed to Checkout →
          </Link>
        </div>
      )}
    </div>
  )
}
