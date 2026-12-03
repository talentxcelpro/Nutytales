'use client'

import React, { useState } from 'react'
import Image from 'next/image'

export interface FBTProduct {
  id: string
  sku: string
  slug: string
  name: string
  variantLabel: string
  price: number
  image: string
}

interface FrequentlyBoughtTogetherProps {
  primaryProduct: FBTProduct
  companionProduct: FBTProduct
  bundleDiscountPct?: number
  onAddBothToCart: (items: { product: FBTProduct; finalPrice: number }[]) => void
}

export default function FrequentlyBoughtTogether({
  primaryProduct,
  companionProduct,
  bundleDiscountPct = 7,
  onAddBothToCart,
}: FrequentlyBoughtTogetherProps) {
  const [includeCompanion, setIncludeCompanion] = useState(true)

  const rawCombined = primaryProduct.price + companionProduct.price
  const discountedCombined = Math.round(rawCombined * (1 - bundleDiscountPct / 100))
  const savings = rawCombined - discountedCombined

  const activeTotal = includeCompanion ? discountedCombined : primaryProduct.price

  const handleAddBundle = () => {
    if (!includeCompanion) {
      onAddBothToCart([{ product: primaryProduct, finalPrice: primaryProduct.price }])
      return
    }
    const primaryDiscounted = Math.round(
      primaryProduct.price * (1 - bundleDiscountPct / 100)
    )
    const companionDiscounted = discountedCombined - primaryDiscounted

    onAddBothToCart([
      { product: primaryProduct, finalPrice: primaryDiscounted },
      { product: companionProduct, finalPrice: companionDiscounted },
    ])
  }

  return (
    <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-stone-900">
          Frequently Bought Together
        </h3>
        {includeCompanion && (
          <span className="text-[11px] font-semibold bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded-full">
            Save ₹{savings} ({bundleDiscountPct}% Bundle Off)
          </span>
        )}
      </div>

      {/* Visual Pairing Row */}
      <div className="flex items-center gap-3 mb-4">
        <div className="relative w-16 h-16 rounded-xl border border-stone-200 overflow-hidden bg-stone-50 shrink-0">
          <Image
            src={primaryProduct.image}
            alt={primaryProduct.name}
            fill
            className="object-cover"
          />
        </div>

        <span className="text-lg font-bold text-stone-400">+</span>

        <div
          className={`relative w-16 h-16 rounded-xl border overflow-hidden bg-stone-50 shrink-0 transition ${
            includeCompanion ? 'border-emerald-700' : 'border-stone-200 opacity-40'
          }`}
        >
          <Image
            src={companionProduct.image}
            alt={companionProduct.name}
            fill
            className="object-cover"
          />
        </div>

        <div className="ml-auto text-right">
          <p className="text-xs text-stone-500">Bundle Total</p>
          <div className="flex items-baseline justify-end gap-1.5">
            <span className="text-base font-bold text-stone-900">
              ₹{activeTotal.toLocaleString('en-IN')}
            </span>
            {includeCompanion && (
              <span className="text-xs text-stone-400 line-through">
                ₹{rawCombined.toLocaleString('en-IN')}
              </span>
            )}
          </div>
          {activeTotal >= 1999 && (
            <p className="text-[10px] font-semibold text-amber-700">
              + Unlocks Free NutyTales Card
            </p>
          )}
        </div>
      </div>

      {/* Checkboxes */}
      <div className="space-y-2 border-t border-stone-100 pt-3 mb-3.5 text-xs">
        <label className="flex items-center justify-between text-stone-700">
          <span className="flex items-center gap-2">
            <input
              type="checkbox"
              checked
              disabled
              className="rounded accent-emerald-800"
            />
            <span>
              <strong>This item:</strong> {primaryProduct.name} ({primaryProduct.variantLabel})
            </span>
          </span>
          <span className="font-semibold">₹{primaryProduct.price}</span>
        </label>

        <label className="flex items-center justify-between text-stone-800 cursor-pointer">
          <span className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={includeCompanion}
              onChange={(e) => setIncludeCompanion(e.target.checked)}
              className="rounded accent-emerald-800 cursor-pointer"
            />
            <span>
              {companionProduct.name} ({companionProduct.variantLabel})
            </span>
          </span>
          <span className="font-semibold">₹{companionProduct.price}</span>
        </label>
      </div>

      <button
        type="button"
        onClick={handleAddBundle}
        className="w-full py-2.5 rounded-xl bg-emerald-900 text-white text-xs font-bold hover:bg-emerald-800 transition cursor-pointer"
      >
        {includeCompanion
          ? `Add Both to Bag · ₹${activeTotal.toLocaleString('en-IN')}`
          : `Add Selected Item · ₹${activeTotal.toLocaleString('en-IN')}`}
      </button>
    </div>
  )
}
