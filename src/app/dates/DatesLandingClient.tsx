'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import Image from 'next/image'

export interface DateSKU {
  id: string
  name: string
  slug: string
  variety: string
  origin: string
  country: 'Jordan' | 'Saudi Arabia' | 'Iran' | 'UAE & Oman' | 'Tunisia'
  grade: string
  basePrice250g: number
  mrp250g: number
  shortDesc: string
  badge?: string
  image: string
  isGiftOrCombo?: boolean
}

const DATES_SKUS: DateSKU[] = [
  {
    id: 'dat-001-xl',
    name: 'Royal Medjool Dates — XL Jumbo',
    slug: 'royal-medjool-dates-xl-jumbo',
    variety: 'Medjool',
    origin: 'Jordan Valley',
    country: 'Jordan',
    grade: 'XL Jumbo Reserve',
    basePrice250g: 1899,
    mrp250g: 2199,
    shortDesc: 'Top 5% harvest. Extra-large, velvety skin with deep caramel-toffee richness.',
    badge: 'Bestseller',
    image: '/images/medjool-xl-jumbo.jpg',
  },
  {
    id: 'dat-001',
    name: 'Royal Medjool Dates — Normal',
    slug: 'medjool-dates-premium',
    variety: 'Medjool',
    origin: 'Jordan Valley',
    country: 'Jordan',
    grade: 'Normal Grade',
    basePrice250g: 1299,
    mrp250g: 1499,
    shortDesc: 'Classic Jordan Valley Medjool — soft, moist flesh and rich natural sweetness.',
    badge: 'Popular',
    image: '/images/dates-box-250g.webp',
  },
  {
    id: 'dat-004',
    name: 'Kalmi Dates (Madinah)',
    slug: 'kalmi-dates-madinah',
    variety: 'Kalmi',
    origin: 'Madinah, Saudi Arabia',
    country: 'Saudi Arabia',
    grade: 'Grade A Select',
    basePrice250g: 1199,
    mrp250g: 1399,
    shortDesc: 'Deep mahogany-black Kalmi khajoor — firm, tender bite with zero added sugar.',
    badge: '66.7% Customer Pick',
    image: '/images/kalmi-dates-madinah.jpg',
  },
  {
    id: 'dat-003',
    name: 'Royal Ajwa Dates (Madinah Al-Aliya)',
    slug: 'royal-ajwa-dates-madinah',
    variety: 'Ajwa',
    origin: 'Madinah Al-Munawwarah',
    country: 'Saudi Arabia',
    grade: 'Grade A VIP Reserve',
    basePrice250g: 2450,
    mrp250g: 2999,
    shortDesc: 'Sacred Al-Aliya Ajwa — velvety midnight-black dates rich in antioxidants.',
    badge: 'VIP Reserve',
    image: '/images/ajwa-dates-pouch-250g.webp',
  },
  {
    id: 'dat-002',
    name: 'Safawi Dates (Madinah)',
    slug: 'safawi-dates-saudi',
    variety: 'Safawi',
    origin: 'Madinah, Saudi Arabia',
    country: 'Saudi Arabia',
    grade: 'Grade A',
    basePrice250g: 950,
    mrp250g: 1150,
    shortDesc: 'Dark, semi-dry Safawi dates — mild sweetness, ideal for daily snacking.',
    image: '/images/wanan-dates-2.jpg',
  },
  {
    id: 'dat-005',
    name: 'Mabroom Dates (Al-Ula)',
    slug: 'mabroom-dates-saudi',
    variety: 'Mabroom',
    origin: 'Al-Ula, Saudi Arabia',
    country: 'Saudi Arabia',
    grade: 'Premium Slender',
    basePrice250g: 1349,
    mrp250g: 1599,
    shortDesc: 'Long, slender bronze-brown dates with a pleasant chewy texture and low GI.',
    image: '/images/mabroom-dates-pouch-250g.webp',
  },
  {
    id: 'dat-006',
    name: 'Sukkari Rutab (Soft Golden)',
    slug: 'sukkari-rutab-dates',
    variety: 'Sukkari',
    origin: 'Al-Qassim, Saudi Arabia',
    country: 'Saudi Arabia',
    grade: 'Golden Rutab',
    basePrice250g: 1149,
    mrp250g: 1350,
    shortDesc: 'Melt-in-the-mouth golden honeyed dates — naturally creamy and indulgent.',
    image: '/images/sukkari-dates-1.jpg',
  },
  {
    id: 'dat-007',
    name: 'Kimia / Mazafati Dates (Bam)',
    slug: 'kimia-mazafati-dates',
    variety: 'Kimia',
    origin: 'Bam, Iran',
    country: 'Iran',
    grade: 'Fresh Harvest',
    basePrice250g: 699,
    mrp250g: 850,
    shortDesc: 'Plump, dark, ultra-soft Iranian Kimia dates — high moisture and rich cocoa notes.',
    image: '/images/ajwa-dates-macro.jpg',
  },
  {
    id: 'dat-008',
    name: 'Khudri Dates (Riyadh)',
    slug: 'khudri-dates-saudi',
    variety: 'Khudri',
    origin: 'Riyadh, Saudi Arabia',
    country: 'Saudi Arabia',
    grade: 'Grade A',
    basePrice250g: 849,
    mrp250g: 999,
    shortDesc: 'Dark-brown, moderately sweet dates with a wrinkled skin and energising bite.',
    image: '/images/mabroom-dates-macro.jpg',
  },
  {
    id: 'dat-009',
    name: 'Omani Fardh Dates',
    slug: 'omani-fardh-dates',
    variety: 'Fardh',
    origin: 'Muscat, Oman',
    country: 'UAE & Oman',
    grade: 'Export Grade',
    basePrice250g: 649,
    mrp250g: 799,
    shortDesc: 'Everyday favourite — rich dark skin, tender flesh, and balanced sweetness.',
    image: '/images/amber-dates-1.jpg',
  },
  {
    id: 'dat-010',
    name: 'Deglet Noor (Branch Dates)',
    slug: 'deglet-noor-dates',
    variety: 'Deglet Noor',
    origin: 'Tozeur, Tunisia',
    country: 'Tunisia',
    grade: 'Sun-Ripened',
    basePrice250g: 899,
    mrp250g: 1099,
    shortDesc: 'Translucent amber "Dates of Light" — delicate nutty-honey flavour, never cloying.',
    image: '/images/amber-dates-2.jpg',
  },
  {
    id: 'dat-011',
    name: 'Zahidi Golden Dates',
    slug: 'zahidi-golden-dates',
    variety: 'Zahidi',
    origin: 'Shiraz, Iran',
    country: 'Iran',
    grade: 'Semi-Dry',
    basePrice250g: 599,
    mrp250g: 749,
    shortDesc: 'Firm, golden-amber semi-dry dates with a mild nutty finish — great for baking.',
    image: '/images/sukkari-dates-2.jpg',
  },
  {
    id: 'dat-012',
    name: 'Pitted Medjool Dates (Seedless)',
    slug: 'pitted-medjool-dates',
    variety: 'Medjool',
    origin: 'Jordan Valley',
    country: 'Jordan',
    grade: 'Chef & Smoothie Cut',
    basePrice250g: 1399,
    mrp250g: 1649,
    shortDesc: 'Hand-pitted Jordan Medjool — ready for smoothies, energy balls, and snacking.',
    image: '/images/anbara-dates-2.jpg',
  },
  {
    id: 'dat-013',
    name: 'Almond & Pistachio Stuffed Medjool',
    slug: 'stuffed-medjool-dates',
    variety: 'Stuffed & Combos',
    origin: 'Jordan Valley',
    country: 'Jordan',
    grade: 'Artisan Reserve',
    basePrice250g: 1599,
    mrp250g: 1899,
    shortDesc: 'Jumbo Medjool dates hand-stuffed with roasted Mamra almonds & Iranian pistachios.',
    badge: 'Gift Favourite',
    image: '/images/amber-dates-3.jpg',
    isGiftOrCombo: true,
  },
  {
    id: 'dat-014',
    name: 'Madinah Trio Khajoor Gift Box',
    slug: 'madinah-trio-gift-box',
    variety: 'Stuffed & Combos',
    origin: 'Madinah, Saudi Arabia',
    country: 'Saudi Arabia',
    grade: 'Luxury Assortment',
    basePrice250g: 1999,
    mrp250g: 2399,
    shortDesc: 'Curated tasting box featuring Ajwa, Kalmi, and Mabroom dates in a gold-foiled tin.',
    badge: 'Gift Box',
    image: '/images/sukkari-dates-3.jpg',
    isGiftOrCombo: true,
  },
  {
    id: 'dat-015',
    name: 'Medjool XL + Kalmi Power Combo',
    slug: 'medjool-kalmi-combo',
    variety: 'Stuffed & Combos',
    origin: 'Jordan & Saudi Arabia',
    country: 'Jordan',
    grade: 'Bestseller Duo',
    basePrice250g: 2799,
    mrp250g: 3098,
    shortDesc: 'Our #1 customer duo: Royal Medjool XL Jumbo + Madinah Kalmi Dates with combo savings.',
    badge: 'Save ₹299',
    image: '/images/amber-dates-5.jpg',
    isGiftOrCombo: true,
  },
]

const VARIETIES = [
  'All',
  'Medjool',
  'Kalmi',
  'Ajwa',
  'Safawi',
  'Mabroom',
  'Sukkari',
  'Kimia',
  'Khudri',
  'Fardh',
  'Deglet Noor',
  'Zahidi',
  'Stuffed & Combos',
]

const COUNTRIES = ['All', 'Jordan', 'Saudi Arabia', 'Iran', 'UAE & Oman', 'Tunisia']

const PRICE_RANGES = [
  { label: 'All Prices', value: 'all' },
  { label: 'Under ₹1,000', value: 'under-1000' },
  { label: '₹1,000 – ₹1,500', value: '1000-1500' },
  { label: '₹1,500+', value: 'above-1500' },
]

const PACK_SIZES = [
  { label: '250g', multiplier: 1, discount: 1 },
  { label: '500g', multiplier: 2, discount: 0.96 },
  { label: '1kg', multiplier: 4, discount: 0.92 },
] as const

export default function DatesLandingClient() {
  const [selectedVariety, setSelectedVariety] = useState('All')
  const [selectedCountry, setSelectedCountry] = useState('All')
  const [selectedPrice, setSelectedPrice] = useState('all')
  const [packSize, setPackSize] = useState<'250g' | '500g' | '1kg'>('250g')

  const packConfig = PACK_SIZES.find((p) => p.label === packSize) || PACK_SIZES[0]

  const getPackPrice = (base250g: number) =>
    Math.round(base250g * packConfig.multiplier * packConfig.discount)

  const filteredSkus = useMemo(() => {
    return DATES_SKUS.filter((sku) => {
      if (selectedVariety !== 'All' && sku.variety !== selectedVariety) return false
      if (selectedCountry !== 'All' && sku.country !== selectedCountry) return false
      const price = getPackPrice(sku.basePrice250g)
      if (selectedPrice === 'under-1000' && price >= 1000) return false
      if (selectedPrice === '1000-1500' && (price < 1000 || price > 1500)) return false
      if (selectedPrice === 'above-1500' && price <= 1500) return false
      return true
    })
  }, [selectedVariety, selectedCountry, selectedPrice, packSize])

  const giftAndCombos = DATES_SKUS.filter((s) => s.isGiftOrCombo)

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1A1614]">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[#1A1412] text-[#FAF7F2] py-16 md:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-4 py-1.5 text-xs font-medium text-[#E5C158] mb-6">
              <span>✦</span>
              <span>India&apos;s Curated Destination for Premium Khajoor</span>
            </div>
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-serif font-bold tracking-tight leading-tight mb-6">
              The Royal Khajoor Collection
            </h1>
            <p className="text-lg md:text-xl text-[#D6CFC7] leading-relaxed mb-8">
              16 hand-selected date varieties sourced directly from the Jordan Valley, Madinah, Bam,
              and Oman. Freshly packed in 250g, 500g, and 1kg airtight pouches with zero added sugar.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <a
                href="#collection"
                className="inline-flex items-center gap-2 rounded-full bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#1A1412] hover:bg-[#E5C158] transition"
              >
                Explore 16 Date SKUs
                <span>→</span>
              </a>
              <a
                href="#gift-combos"
                className="inline-flex items-center gap-2 rounded-full border border-[#FAF7F2]/25 px-6 py-3 text-sm font-semibold text-[#FAF7F2] hover:bg-[#FAF7F2]/10 transition"
              >
                <span>🎁</span>
                Gift Boxes &amp; Combos
              </a>
            </div>
          </div>

          {/* Trust Bar */}
          <div className="mt-12 grid grid-cols-2 md:grid-cols-4 gap-4 pt-8 border-t border-white/10 text-sm text-[#D6CFC7]">
            <div className="flex items-center gap-2.5">
              <span className="text-[#D4AF37]">✓</span>
              <span>100% Natural, Zero Added Sugar</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-[#D4AF37]">📍</span>
              <span>5 Single-Origin Countries</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-[#D4AF37]">📦</span>
              <span>250g, 500g &amp; 1kg Packs</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-[#D4AF37]">🚚</span>
              <span>Cold-Chain Freshness</span>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Highlight: Medjool Variants & Kalmi */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 relative z-10">
        <div className="grid md:grid-cols-3 gap-6">
          <div className="rounded-2xl bg-white p-6 shadow-md border border-[#E8E0D5]">
            <span className="inline-block text-xs font-semibold uppercase tracking-wider text-[#8C6239] mb-2">
              King of Dates • Jordan Valley
            </span>
            <h2 className="text-xl font-serif font-bold mb-1">Royal Medjool — XL Jumbo</h2>
            <p className="text-sm text-[#5C534A] mb-4">
              Top 5% extra-large reserve with deep caramel-toffee richness.
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#1A1614]">₹1,899</span>
              <span className="text-sm line-through text-[#8C8278]">₹2,199</span>
              <span className="text-xs text-[#5C534A]">/ 250g</span>
            </div>
          </div>

          <div className="rounded-2xl bg-white p-6 shadow-md border border-[#E8E0D5]">
            <span className="inline-block text-xs font-semibold uppercase tracking-wider text-[#8C6239] mb-2">
              Classic Harvest • Jordan Valley
            </span>
            <h2 className="text-xl font-serif font-bold mb-1">Royal Medjool — Normal</h2>
            <p className="text-sm text-[#5C534A] mb-4">
              Plump, moist everyday Medjool with rich natural sweetness.
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#1A1614]">₹1,299</span>
              <span className="text-sm line-through text-[#8C8278]">₹1,499</span>
              <span className="text-xs text-[#5C534A]">/ 250g</span>
            </div>
          </div>

          <div className="rounded-2xl bg-white p-6 shadow-md border border-[#E8E0D5]">
            <span className="inline-block text-xs font-semibold uppercase tracking-wider text-[#8C6239] mb-2">
              Customer Favourite • Madinah
            </span>
            <h2 className="text-xl font-serif font-bold mb-1">Kalmi Dates (Madinah)</h2>
            <p className="text-sm text-[#5C534A] mb-4">
              Authentic dark-brown Kalmi khajoor — firm, tender, and mineral-rich.
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#1A1614]">₹1,199</span>
              <span className="text-sm line-through text-[#8C8278]">₹1,399</span>
              <span className="text-xs text-[#5C534A]">/ 250g</span>
            </div>
          </div>
        </div>
      </section>

      {/* Filters & Collection */}
      <section id="collection" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-3xl font-serif font-bold">Premium Khajoor Collection</h2>
            <p className="text-[#5C534A] mt-1">
              Filter by variety, price range, country of origin, or pack size.
            </p>
          </div>

          {/* Pack Size Selector */}
          <div className="flex items-center gap-2 bg-white p-1.5 rounded-xl border border-[#E8E0D5] self-start">
            <span className="text-xs font-medium text-[#5C534A] px-2">Pack Size:</span>
            {PACK_SIZES.map((p) => (
              <button
                key={p.label}
                onClick={() => setPackSize(p.label)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  packSize === p.label
                    ? 'bg-[#1A1412] text-[#FAF7F2]'
                    : 'text-[#5C534A] hover:bg-[#FAF7F2]'
                }`}
              >
                {p.label}
                {p.discount < 1 && (
                  <span className="ml-1 text-[10px] text-[#D4AF37]">
                    (-{Math.round((1 - p.discount) * 100)}%)
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Filter Controls */}
        <div className="bg-white rounded-2xl p-5 border border-[#E8E0D5] mb-8 space-y-5">
          {/* Shop by Variety */}
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5C534A] mb-2.5">
              <span>▾</span>
              <span>Shop by Variety</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {VARIETIES.map((v) => (
                <button
                  key={v}
                  onClick={() => setSelectedVariety(v)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition ${
                    selectedVariety === v
                      ? 'bg-[#1A1412] text-white border-[#1A1412]'
                      : 'bg-[#FAF7F2] text-[#1A1614] border-[#E8E0D5] hover:border-[#8C6239]'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-5 pt-4 border-t border-[#E8E0D5]">
            {/* Shop by Country of Origin */}
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5C534A] mb-2.5">
                <span>📍</span>
                <span>Shop by Country of Origin</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {COUNTRIES.map((c) => (
                  <button
                    key={c}
                    onClick={() => setSelectedCountry(c)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      selectedCountry === c
                        ? 'bg-[#8C6239] text-white border-[#8C6239]'
                        : 'bg-[#FAF7F2] text-[#1A1614] border-[#E8E0D5] hover:border-[#8C6239]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {/* Shop by Price */}
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5C534A] mb-2.5">
                <span>★</span>
                <span>Shop by Price ({packSize})</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {PRICE_RANGES.map((pr) => (
                  <button
                    key={pr.value}
                    onClick={() => setSelectedPrice(pr.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      selectedPrice === pr.value
                        ? 'bg-[#8C6239] text-white border-[#8C6239]'
                        : 'bg-[#FAF7F2] text-[#1A1614] border-[#E8E0D5] hover:border-[#8C6239]'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Product Grid */}
        {filteredSkus.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-[#E8E0D5]">
            <p className="text-lg font-medium mb-2">No dates match these filters</p>
            <p className="text-sm text-[#5C534A] mb-4">
              Try resetting your variety, country, or price filter.
            </p>
            <button
              onClick={() => {
                setSelectedVariety('All')
                setSelectedCountry('All')
                setSelectedPrice('all')
              }}
              className="px-5 py-2 rounded-full bg-[#1A1412] text-white text-sm font-medium"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {filteredSkus.map((sku) => {
              const price = getPackPrice(sku.basePrice250g)
              const mrp = getPackPrice(sku.mrp250g)
              return (
                <div
                  key={sku.id}
                  className="group bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden flex flex-col hover:shadow-lg transition"
                >
                  <div className="relative h-52 bg-[#F3EDE4]">
                    <Image
                      src={sku.image}
                      alt={sku.name}
                      fill
                      className="object-cover group-hover:scale-105 transition duration-300"
                    />
                    {sku.badge && (
                      <span className="absolute top-3 left-3 rounded-full bg-[#1A1412] text-[#E5C158] px-3 py-1 text-[11px] font-semibold">
                        {sku.badge}
                      </span>
                    )}
                    <span className="absolute bottom-3 right-3 rounded-full bg-white/90 backdrop-blur px-2.5 py-1 text-[11px] font-medium text-[#1A1614]">
                      {sku.country}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C6239] mb-1">
                      {sku.variety} • {sku.grade}
                    </div>
                    <h3 className="font-serif font-bold text-lg leading-snug mb-2">{sku.name}</h3>
                    <p className="text-xs text-[#5C534A] line-clamp-2 mb-4 flex-1">
                      {sku.shortDesc}
                    </p>

                    <div className="pt-3 border-t border-[#E8E0D5] flex items-center justify-between">
                      <div>
                        <span className="text-xl font-bold text-[#1A1614]">
                          ₹{price.toLocaleString('en-IN')}
                        </span>
                        <span className="ml-1.5 text-xs line-through text-[#8C8278]">
                          ₹{mrp.toLocaleString('en-IN')}
                        </span>
                        <div className="text-[11px] text-[#5C534A]">{packSize} Pack</div>
                      </div>
                      <Link
                        href={`/shop?category=dates&product=${sku.slug}`}
                        className="inline-flex items-center gap-1 rounded-full bg-[#1A1412] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8C6239] transition"
                      >
                        Order
                        <span>→</span>
                      </Link>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Gift Boxes & Combo Offers */}
      <section id="gift-combos" className="bg-[#1A1412] text-[#FAF7F2] py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                Festive &amp; Corporate Gifting
              </span>
              <h2 className="text-3xl font-serif font-bold mt-1">Gift Boxes &amp; Combo Offers</h2>
              <p className="text-[#D6CFC7] mt-1 max-w-2xl">
                Curated Khajoor assortments, nut-stuffed Medjool, and value combos designed for
                Ramadan, Diwali, weddings, and corporate gifting.
              </p>
            </div>
            <Link
              href="/gifting"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#E5C158] hover:underline"
            >
              View All Gifting Options
              <span>→</span>
            </Link>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {giftAndCombos.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-white/5 border border-white/10 p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                      {item.grade}
                    </span>
                    {item.badge && (
                      <span className="rounded-full bg-[#D4AF37]/20 text-[#E5C158] px-2.5 py-0.5 text-xs font-medium">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <h3 className="text-xl font-serif font-bold mb-2">{item.name}</h3>
                  <p className="text-sm text-[#D6CFC7] mb-6">{item.shortDesc}</p>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-white/10">
                  <div>
                    <span className="text-2xl font-bold text-white">
                      ₹{item.basePrice250g.toLocaleString('en-IN')}
                    </span>
                    <span className="ml-2 text-xs line-through text-[#8C8278]">
                      ₹{item.mrp250g.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <Link
                    href={`/shop?category=dates&product=${item.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#1A1412] hover:bg-[#E5C158] transition"
                  >
                    <span>✓</span>
                    Select
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
