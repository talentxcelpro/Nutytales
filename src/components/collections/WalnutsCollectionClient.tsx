'use client'

import React, { useMemo, useState } from 'react'
import { Product } from '@/lib/products-data'
import ShopProductCard from '@/components/shop/ShopProductCard'

interface WalnutsCollectionClientProps {
  wholeWalnuts: Product[]
  kernelWalnuts: Product[]
}

export default function WalnutsCollectionClient({
  wholeWalnuts,
  kernelWalnuts,
}: WalnutsCollectionClientProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'whole' | 'kernels'>('all')
  const [originFilter, setOriginFilter] = useState<'all' | 'kashmir' | 'california' | 'chile'>('all')
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc'>('featured')
  const [search, setSearch] = useState('')

  const filterAndSort = (list: Product[]) => {
    const q = search.trim().toLowerCase()
    const filtered = list.filter((p) => {
      if (originFilter !== 'all') {
        const hay = `${p.origin} ${p.name}`.toLowerCase()
        if (!hay.includes(originFilter)) return false
      }
      if (q) {
        const hay = `${p.name} ${p.origin} ${p.grade} ${p.shortDesc}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    if (sortBy === 'price-asc') {
      return [...filtered].sort((a, b) => (a.variants[0]?.retailPrice ?? a.retailPrice) - (b.variants[0]?.retailPrice ?? b.retailPrice))
    }
    if (sortBy === 'price-desc') {
      return [...filtered].sort((a, b) => (b.variants[0]?.retailPrice ?? b.retailPrice) - (a.variants[0]?.retailPrice ?? a.retailPrice))
    }
    return filtered
  }

  const visibleWhole = useMemo(
    () => (categoryFilter === 'kernels' ? [] : filterAndSort(wholeWalnuts)),
    [wholeWalnuts, categoryFilter, originFilter, sortBy, search]
  )
  const visibleKernels = useMemo(
    () => (categoryFilter === 'whole' ? [] : filterAndSort(kernelWalnuts)),
    [kernelWalnuts, categoryFilter, originFilter, sortBy, search]
  )

  return (
    <div className="space-y-8">
      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-[#EAE3D5] p-3 sm:p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All (11)' },
              { id: 'whole', label: 'Whole Walnuts (5)' },
              { id: 'kernels', label: 'Walnut Kernels (6)' },
            ] as const
          ).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryFilter(c.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                categoryFilter === c.id
                  ? 'bg-[#17233B] text-white'
                  : 'bg-[#FAF5ED] text-[#17233B] hover:bg-[#EFE6D5]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as any)}
            className="px-3 py-1.5 rounded-xl border border-[#EAE3D5] bg-white text-xs text-[#17233B]"
            aria-label="Filter by origin"
          >
            <option value="all">All Origins</option>
            <option value="kashmir">Kashmir</option>
            <option value="california">California</option>
            <option value="chile">Chile</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-1.5 rounded-xl border border-[#EAE3D5] bg-white text-xs text-[#17233B]"
            aria-label="Sort products"
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>

          <input
            type="search"
            placeholder="Search walnuts..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#EAE3D5] text-xs text-[#17233B] w-full sm:w-44"
          />
        </div>
      </div>

      {/* Section 1: Whole Walnuts – Akhrot Sabut */}
      {visibleWhole.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between border-b border-[#EAE3D5] pb-2">
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#17233B]">
              Whole Walnuts – Akhrot Sabut
            </h2>
            <span className="text-xs text-[#7A6D5E]">{visibleWhole.length} products</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-6">
            {visibleWhole.map((prod) => (
              <ShopProductCard key={prod.id} product={prod} priority={false} />
            ))}
          </div>
        </section>
      )}

      {/* Section 2: Premium Walnut Kernels – Akhrot Giri */}
      {visibleKernels.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between border-b border-[#EAE3D5] pb-2">
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#17233B]">
              Premium Walnut Kernels – Akhrot Giri
            </h2>
            <span className="text-xs text-[#7A6D5E]">{visibleKernels.length} products</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-6">
            {visibleKernels.map((prod) => (
              <ShopProductCard key={prod.id} product={prod} priority={false} />
            ))}
          </div>
        </section>
      )}

      {visibleWhole.length === 0 && visibleKernels.length === 0 && (
        <div className="bg-white rounded-2xl border border-[#EAE3D5] p-8 text-center text-sm text-[#7A6D5E]">
          No walnut products match your current filters.
        </div>
      )}
    </div>
  )
}
