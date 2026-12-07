'use client'

import React, { useState, useMemo } from 'react'
import Image from 'next/image'
import { trackMetaEvent } from '@/lib/analytics'

export interface HarvestBoxItem {
  id: string
  sku: string
  name: string
  origin: string
  weightLabel: string
  retailPrice: number
  surcharge?: number
  image: string
}

interface MonthlyHarvestBoxProps {
  items?: HarvestBoxItem[]
  onAddBundleToCart?: (bundlePayload: {
    tier: 3 | 4
    selectedItems: HarvestBoxItem[]
    totalPrice: number
    totalRetailValue: number
  }) => void
}

const DEFAULT_HARVEST_ITEMS: HarvestBoxItem[] = [
  {
    id: 'alm-001',
    sku: 'CAL-ALM-500',
    name: 'California Almonds Premium',
    origin: 'California, USA',
    weightLabel: '500g',
    retailPrice: 650,
    image: '/images/almonds-pouch-250g.webp',
  },
  {
    id: 'wln-001',
    sku: 'KSH-WLN-500',
    name: 'Kashmiri Kagzi Walnuts',
    origin: 'Budgam, Kashmir',
    weightLabel: '500g',
    retailPrice: 980,
    image: '/images/walnuts-pouch-250g.webp',
  },
  {
    id: 'csw-001',
    sku: 'GOA-CSW-500',
    name: 'W240 Premium Cashews',
    origin: 'Kerala & Goa',
    weightLabel: '500g',
    retailPrice: 754,
    image: '/images/cashews-pouch-250g.webp',
  },
  {
    id: 'mkh-001',
    sku: 'MTH-MKH-500',
    name: 'NutyTales Jumbo 6-Suta Makhana',
    origin: 'Mithila, Bihar',
    weightLabel: '500g',
    retailPrice: 879,
    image: '/images/makhana-pouch-250g.webp',
  },
  {
    id: 'rsn-001',
    sku: 'AFG-RSN-500',
    name: 'Afghan Green Seedless Raisins',
    origin: 'Kandahar, Afghanistan',
    weightLabel: '500g',
    retailPrice: 320,
    image: '/images/raisins-pouch-250g.webp',
  },
  {
    id: 'anj-001',
    sku: 'AFG-ANJ-500',
    name: 'Royal Afghan Anjeer (Figs)',
    origin: 'Kandahar, Afghanistan',
    weightLabel: '500g',
    retailPrice: 899,
    image: '/images/anjeer-pouch-250g.webp',
  },
  {
    id: 'alm-003',
    sku: 'GRB-ALM-500',
    name: 'Gurbandi Badam (High-Oil)',
    origin: 'Afghanistan',
    weightLabel: '500g',
    retailPrice: 950,
    surcharge: 200,
    image: '/images/gurbandi-almonds-pouch-250g.webp',
  },
  {
    id: 'csw-002',
    sku: 'W180-CSW-500',
    name: 'King Jumbo W180 Cashews',
    origin: 'Goa & Konkan',
    weightLabel: '500g',
    retailPrice: 999,
    surcharge: 200,
    image: '/images/cashews-w180-pouch-250g.webp',
  },
]

export default function MonthlyHarvestBox({
  items = DEFAULT_HARVEST_ITEMS,
  onAddBundleToCart,
}: MonthlyHarvestBoxProps) {
  const [tier, setTier] = useState<3 | 4>(4) // Default to 4-pack (₹2,199) to hit Tier 2 Card unlock
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const basePrice = tier === 3 ? 1699 : 2199

  const selectedItems = useMemo(
    () =>
      selectedIds
        .map((id) => items.find((item) => item.id === id))
        .filter((item): item is HarvestBoxItem => Boolean(item)),
    [selectedIds, items]
  )

  const surchargeTotal = useMemo(
    () => selectedItems.reduce((sum, item) => sum + (item.surcharge || 0), 0),
    [selectedItems]
  )

  const retailTotal = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.retailPrice, 0),
    [selectedItems]
  )

  const finalPrice = basePrice + surchargeTotal
  const remainingSlots = tier - selectedIds.length
  const savings = Math.max(0, retailTotal - finalPrice)

  const handleToggleItem = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds((prev) => prev.filter((itemId) => itemId !== id))
      return
    }
    if (selectedIds.length < tier) {
      setSelectedIds((prev) => [...prev, id])
    }
  }

  const handleTierChange = (newTier: 3 | 4) => {
    setTier(newTier)
    if (selectedIds.length > newTier) {
      setSelectedIds((prev) => prev.slice(0, newTier))
    }
  }

  const handleAddBundle = () => {
    if (remainingSlots > 0) return

    if (onAddBundleToCart) {
      onAddBundleToCart({
        tier,
        selectedItems,
        totalPrice: finalPrice,
        totalRetailValue: retailTotal,
      })
      return
    }

    try {
      const existing = JSON.parse(localStorage.getItem('nt_cart') || '[]')
      const bundleItem = {
        productId: `CUSTOM-HARVEST-BOX-${tier}`,
        name: `Monthly Harvest Box (${tier} × 500g Packs)`,
        slug: 'monthly-harvest-box',
        mode: 'retail',
        sizeLabel: selectedItems.map((i) => i.name).join(' + '),
        unitPrice: finalPrice,
        quantity: 1,
        totalPrice: finalPrice,
        image: selectedItems[0]?.image || '/images/almonds-pouch-250g.webp',
      }
      existing.push(bundleItem)
      localStorage.setItem('nt_cart', JSON.stringify(existing))
      window.dispatchEvent(new Event('nt_cart_updated'))
      window.dispatchEvent(new Event('nt_open_cart'))
      trackMetaEvent('AddToCart', {
        value: finalPrice,
        currency: 'INR',
        content_ids: [`CUSTOM-HARVEST-BOX-${tier}`, ...selectedItems.map((i) => i.sku)],
        is_high_aov_bundle: finalPrice >= 1500,
      })
    } catch {
      // fallback
    }
  }

  return (
    <section id="harvest-box" className="scroll-mt-24 py-12 px-4 max-w-7xl mx-auto">
      {/* Header & Tier Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            Custom Family Assortment • Save up to 28%
          </span>
          <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#17233B] mt-1">
            Curate Your Monthly Harvest Box
          </h2>
          <p className="text-sm text-stone-600 mt-1">
            Mix &amp; match 500g nitrogen-sealed packs. Every box unlocks Free Express Air Shipping.
          </p>
        </div>

        {/* Tier Toggle Pills (Defaults to 4-Pack for ₹1,999+ Card Unlock) */}
        <div className="inline-flex rounded-xl bg-stone-100 p-1 border border-stone-200">
          <button
            type="button"
            onClick={() => handleTierChange(3)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
              tier === 3
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Pick Any 3 · ₹1,699
          </button>
          <button
            type="button"
            onClick={() => handleTierChange(4)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition flex items-center gap-1.5 ${
              tier === 4
                ? 'bg-emerald-900 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <span>Pick Any 4 · ₹2,199</span>
            <span className="text-[10px] uppercase bg-amber-400 text-stone-950 font-bold px-1.5 py-0.5 rounded">
              +Free Card
            </span>
          </button>
        </div>
      </div>

      {/* Product Selection Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {items.map((item) => {
          const isSelected = selectedIds.includes(item.id)
          const isDisabled = !isSelected && selectedIds.length >= tier

          return (
            <div
              key={item.id}
              onClick={() => !isDisabled && handleToggleItem(item.id)}
              className={`relative rounded-2xl border p-3 transition cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? 'border-emerald-800 bg-emerald-50/40 ring-1 ring-emerald-800'
                  : isDisabled
                  ? 'border-stone-200 opacity-50 cursor-not-allowed'
                  : 'border-stone-200 bg-white hover:border-stone-400'
              }`}
            >
              {item.surcharge ? (
                <span className="absolute top-2.5 right-2.5 z-10 text-[11px] font-semibold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                  +₹{item.surcharge} Reserve
                </span>
              ) : null}

              <div>
                <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-stone-50 mb-3">
                  <Image
                    src={item.image}
                    alt={item.name}
                    fill
                    sizes="(max-width: 768px) 50vw, 25vw"
                    className="object-cover"
                  />
                </div>
                <p className="text-[11px] text-stone-500">{item.origin}</p>
                <h3 className="text-sm font-semibold text-stone-900 line-clamp-2">
                  {item.name}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  {item.weightLabel} · MRP ₹{item.retailPrice}
                </p>
              </div>

              <button
                type="button"
                disabled={isDisabled}
                className={`mt-3 w-full py-2 rounded-lg text-xs font-semibold transition ${
                  isSelected
                    ? 'bg-emerald-900 text-white'
                    : 'bg-stone-100 text-stone-800 hover:bg-stone-200'
                }`}
              >
                {isSelected ? '✓ Added to Box' : '+ Select Pack'}
              </button>
            </div>
          )
        })}
      </div>

      {/* Sticky / Summary Tray */}
      <div className="rounded-2xl bg-stone-900 text-white p-5 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {Array.from({ length: tier }).map((_, idx) => {
            const slotItem = selectedItems[idx]
            return (
              <div
                key={idx}
                className={`w-14 h-14 rounded-xl border flex items-center justify-center overflow-hidden text-xs ${
                  slotItem
                    ? 'border-emerald-400 bg-stone-800'
                    : 'border-dashed border-stone-600 text-stone-400'
                }`}
              >
                {slotItem ? (
                  <Image
                    src={slotItem.image}
                    alt={slotItem.name}
                    width={56}
                    height={56}
                    className="object-cover w-full h-full"
                  />
                ) : (
                  `#${idx + 1}`
                )}
              </div>
            )
          })}
          <div className="ml-2">
            <p className="text-sm font-semibold">
              {remainingSlots > 0
                ? `Select ${remainingSlots} more pack${remainingSlots > 1 ? 's' : ''} to complete your box`
                : tier === 4
                ? 'Box Complete! Unlocked Free Air Shipping + Free NutyTales Card'
                : 'Box Complete! Unlocked Free Express Air Shipping'}
            </p>
            {savings > 0 && remainingSlots === 0 && (
              <p className="text-xs text-emerald-400 mt-0.5">
                You save ₹{savings.toLocaleString('en-IN')} off individual retail prices
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={remainingSlots > 0}
          onClick={handleAddBundle}
          className={`w-full md:w-auto px-6 py-3.5 rounded-xl text-sm font-bold transition ${
            remainingSlots === 0
              ? 'bg-amber-400 text-stone-950 hover:bg-amber-300 cursor-pointer'
              : 'bg-stone-700 text-stone-400 cursor-not-allowed'
          }`}
        >
          {remainingSlots === 0
            ? `Add Box to Bag · ₹${finalPrice.toLocaleString('en-IN')}`
            : `Pick ${remainingSlots} More`}
        </button>
      </div>
    </section>
  )
}
