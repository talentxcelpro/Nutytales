'use client'

import React, { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PRODUCTS, Product } from '@/lib/products-data'
import { trackMetaEvent } from '@/lib/meta-pixel'

interface SlideData {
  id: string
  tag: string
  tagColor: string
  title: string
  highlight: string
  description: string
  priceText?: string
  originalPrice?: string
  discountBadge?: string
  primaryCtaText: string
  primaryCtaAction: 'checkout' | 'link'
  primaryCtaHref?: string
  secondaryCtaText: string
  secondaryCtaHref: string
  image: string
  alt: string
  bgGradient: string
}

const SLIDES: SlideData[] = [
  {
    id: 'office-goers-daily-nutrition',
    tag: 'Daily Nutrition · ₹65/Day',
    tagColor: 'bg-amber-50 text-[#704B32] border-[#C9A45C]/40',
    title: 'Smart Fuel for a Productive Day',
    highlight: 'Office Goers Daily Nutrition Pack',
    description:
      '30 pre-portioned daily packs with Almonds, Cashews, Walnuts, Khajoor, Anjeer, Raisins & Makhana. 100% natural, no added sugar.',
    priceText: '₹1,950 / 30 Days',
    originalPrice: '₹2,499',
    discountBadge: 'Save 22%',
    primaryCtaText: 'Shop Office Pack',
    primaryCtaAction: 'link',
    primaryCtaHref: '/shop/office-goers-daily-nutrition-pack',
    secondaryCtaText: 'All Daily Packs',
    secondaryCtaHref: '/shop?category=daily-nutrition',
    image: '/images/office-goers-daily-nutrition-pack.jpg.png',
    alt: 'Office Goers Daily Nutrition Pack (30 Days Monthly Pack)',
    bgGradient: 'from-[#FAF7F2] via-[#FDFBF7] to-[#F5ECE0]',
  },
  {
    id: 'kids-daily-nutrition',
    tag: 'Growing Kids · + Free Collectible Magnet',
    tagColor: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    title: '7 Natural Goodies + Collect All 6!',
    highlight: 'Kids Daily Nutrition Pack',
    description:
      '30 pre-portioned daily packs + a FREE Collectible Fridge Magnet / Wooden Keychain inside every pack. 100% natural, zero added sugar.',
    priceText: '₹1,950 / 30 Days',
    originalPrice: '₹2,499',
    discountBadge: 'Save 22%',
    primaryCtaText: 'Shop Kids Pack',
    primaryCtaAction: 'link',
    primaryCtaHref: '/shop/kids-daily-nutrition-pack',
    secondaryCtaText: 'All Daily Packs',
    secondaryCtaHref: '/shop?category=daily-nutrition',
    image: '/images/kids%20image.png',
    alt: 'Kids Daily Nutrition Pack (30 Days Monthly Pack)',
    bgGradient: 'from-[#FDFBF7] via-[#FAF5EB] to-[#F5ECE0]',
  },
  {
    id: 'mamra-almonds',
    tag: 'Unpolished Superfood',
    tagColor: 'bg-amber-50 text-[#704B32] border-[#C9A45C]/40',
    title: '50%+ Natural Oil Potency',
    highlight: 'Authentic Mamra Almonds',
    description:
      'Zero chemical polishing, unbleached, and naturally packed with vital vitamin E. Handpicked from certified mountain groves for clean, daily vitality.',
    priceText: 'Premium Harvest',
    discountBadge: 'Zero Additives',
    primaryCtaText: 'Shop Mamra',
    primaryCtaAction: 'link',
    primaryCtaHref: '/shop/mamra-almonds-kashmiri-badam',
    secondaryCtaText: 'All Dry Fruits',
    secondaryCtaHref: '/shop',
    image: '/images/mamra-almonds-pouch-250g.webp',
    alt: 'Authentic High-Oil Kashmiri Mamra Almonds',
    bgGradient: 'from-[#FAF7F2] via-[#FDFBF7] to-[#F5ECE0]',
  },
  {
    id: 'makhana-special',
    tag: 'Introductory Offer',
    tagColor: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    title: 'Crunch That Loves You Back',
    highlight: 'Mithila Jumbo Makhana',
    description:
      '100% sun-popped 6 Suta whole lotus seeds from Mithila wetlands. Rich in plant protein, zero trans fat, and nitrogen-sealed for unmatched cloud crunch.',
    priceText: '₹1,599 / kg',
    originalPrice: '₹1,999',
    discountBadge: 'Save 20%',
    primaryCtaText: 'Instant Buy',
    primaryCtaAction: 'checkout',
    secondaryCtaText: 'View All Pack Sizes',
    secondaryCtaHref: '/shop/makhana-grade-a-fox-nuts',
    image: '/images/makhana-pouch-250g.webp',
    alt: 'NutyTales Premium Makhana Jumbo 6 Suta',
    bgGradient: 'from-[#FDFBF7] via-[#FAF5EB] to-[#F5ECE0]',
  },
  {
    id: 'kashmir-walnuts',
    tag: 'Budgam Orchards',
    tagColor: 'bg-stone-100 text-stone-800 border-stone-300',
    title: 'Snow-Fed Mountain Goodness',
    highlight: 'Kashmir Kagzi Walnuts',
    description:
      'Paper-thin shell you can crack with your bare hands. Extra-light, buttery walnut halves with cold-climate omega-3 fatty acids directly from valley growers.',
    priceText: '100% In-Shell Raw',
    discountBadge: 'GI Certified',
    primaryCtaText: 'Shop Walnuts',
    primaryCtaAction: 'link',
    primaryCtaHref: '/shop/kashmiri-kagzi-walnuts-in-shell',
    secondaryCtaText: 'Explore Harvest',
    secondaryCtaHref: '/shop?origin=Kashmir%2C+India',
    image: '/images/walnuts-pouch-250g.webp',
    alt: 'Kashmiri Kagzi Walnuts',
    bgGradient: 'from-[#FAF8F5] via-[#F6EFE6] to-[#EDE3D4]',
  },
  {
    id: 'pampore-saffron',
    tag: 'Grade A1 Pure Mongra',
    tagColor: 'bg-rose-50 text-rose-900 border-rose-200',
    title: 'World-Renowned Filaments',
    highlight: 'Pampore Golden Harvest',
    description:
      'Certified Kashmiri Mongra saffron stigmas with intense natural crocin aroma and deep crimson coloring. Lab-tested, chemical-free, and vacuum sealed for potency.',
    priceText: 'Lab Certified Pure',
    discountBadge: 'Highest Grade',
    primaryCtaText: 'Shop Saffron',
    primaryCtaAction: 'link',
    primaryCtaHref: '/shop/kashmir-mongra-saffron-grade-a1',
    secondaryCtaText: 'Specialty Harvest',
    secondaryCtaHref: '/shop?category=wellness-and-specialty',
    image: '/images/saffron-jar-5g.webp',
    alt: 'Pampore Mongra Saffron Grade A1',
    bgGradient: 'from-[#FFF8F8] via-[#FCF3F3] to-[#F8E7E7]',
  },
  {
    id: 'afghan-anjeer',
    tag: 'Naturally Sweet & Pure',
    tagColor: 'bg-amber-50 text-amber-900 border-amber-200',
    title: 'Ancestral Orchard Selection',
    highlight: 'Royal Afghan Anjeer',
    description:
      'Sun-dried mountain figs bursting with natural dietary fiber and zero added sugars, paired with king-sized cashews for royal everyday family snacking.',
    priceText: 'Zero Refined Sugars',
    discountBadge: 'Wild Harvest',
    primaryCtaText: 'Shop Anjeer',
    primaryCtaAction: 'link',
    primaryCtaHref: '/shop/afghan-anjeer-wild-figs',
    secondaryCtaText: 'All Dry Fruits',
    secondaryCtaHref: '/shop',
    image: '/images/anjeer-pouch-250g.webp',
    alt: 'Royal Afghan Anjeer Dried Figs',
    bgGradient: 'from-[#FAF6EE] via-[#FDFBF7] to-[#F3ECD8]',
  },
  {
    id: 'gifting-luxury',
    tag: 'Bespoke Curations',
    tagColor: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    title: 'Festive & Weddings',
    highlight: 'Artisanal Gift Hampers',
    description:
      'Handcrafted solid walnut wood chests, royal velvet keepsake boxes, and customizable brass jars filled with single-origin harvests. Custom corporate branding available.',
    priceText: 'Pan-India Air Delivery',
    discountBadge: 'Custom Branding',
    primaryCtaText: 'Explore Gifting',
    primaryCtaAction: 'link',
    primaryCtaHref: '/gifting',
    secondaryCtaText: 'Weddings',
    secondaryCtaHref: '/weddings',
    image: '/images/corporate-diwali-gifting.jpg',
    alt: 'Nuty Tales Artisanal Gift Hampers',
    bgGradient: 'from-[#F5FAF8] via-[#FAFDFB] to-[#E6F3EE]',
  },
]

const CATEGORY_TILES = [
  {
    title: 'Jumbo Makhana',
    subtitle: '6 Suta · ₹899/kg',
    tag: '★ 40% OFF',
    href: '/shop/makhana-grade-a-fox-nuts',
    image: '/images/makhana-pouch-250g.webp',
    bgColor: 'bg-[#FAF6EE] hover:bg-[#F5ECD8] border-amber-200/70',
  },
  {
    title: 'Kagzi Walnuts',
    subtitle: 'Thin Shell · High Oil',
    tag: 'GI Certified',
    href: '/shop/kashmiri-kagzi-walnuts-in-shell',
    image: '/images/walnuts-pouch-250g.webp',
    bgColor: 'bg-[#FAF7F2] hover:bg-[#F2EAE0] border-stone-200/70',
  },
  {
    title: 'Mamra Almonds',
    subtitle: '100% Unpolished',
    tag: 'Ancestral',
    href: '/shop/mamra-almonds-kashmiri-badam',
    image: '/images/mamra-almonds-pouch-250g.webp',
    bgColor: 'bg-[#FAF5EC] hover:bg-[#F5ECE0] border-orange-200/70',
  },
  {
    title: 'Mongra Saffron',
    subtitle: 'Pampore Crimson',
    tag: 'A1 Purity',
    href: '/shop/kashmir-mongra-saffron-grade-a1',
    image: '/images/saffron-jar-5g.webp',
    bgColor: 'bg-[#FCF5F5] hover:bg-[#F9ECEC] border-rose-200/70',
  },
  {
    title: 'Afghan Anjeer',
    subtitle: 'Sun-Dried Figs',
    tag: 'Zero Sugar',
    href: '/shop/afghan-anjeer-wild-figs',
    image: '/images/anjeer-pouch-250g.webp',
    bgColor: 'bg-[#FAF7F0] hover:bg-[#F4ECE0] border-amber-200/70',
  },
  {
    title: 'Gift Hampers',
    subtitle: 'Wedding & Corporate',
    tag: 'Bespoke',
    href: '/gifting',
    image: '/images/corporate-diwali-gifting.jpg',
    bgColor: 'bg-[#F4F9F6] hover:bg-[#EAF4EE] border-emerald-200/70',
  },
]

const SLIDE_INTERVAL_MS = 4500

export default function HeroBannerSuite() {
  const router = useRouter()
  const [currentSlide, setCurrentSlide] = useState(0)

  // Touch swipe support
  const touchStartX = useRef<number | null>(null)
  const touchEndX = useRef<number | null>(null)

  // Unconditional Auto-Advance Timer (Always rotates automatically every 4.5s)
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % SLIDES.length)
    }, SLIDE_INTERVAL_MS)

    return () => clearInterval(timer)
  }, [currentSlide])

  const goToNextSlide = () => {
    setCurrentSlide((prev) => (prev + 1) % SLIDES.length)
  }

  const goToPrevSlide = () => {
    setCurrentSlide((prev) => (prev === 0 ? SLIDES.length - 1 : prev - 1))
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX
  }

  const handleTouchEnd = () => {
    if (!touchStartX.current || !touchEndX.current) return
    const diff = touchStartX.current - touchEndX.current
    if (diff > 40) {
      goToNextSlide()
    } else if (diff < -40) {
      goToPrevSlide()
    }
    touchStartX.current = null
    touchEndX.current = null
  }

  const handleInstantBuyMakhana = () => {
    try {
      const existing = JSON.parse(localStorage.getItem('nt_cart') || '[]')
      const cartItem = {
        productId: 'mkh-001',
        name: 'NutyTales Premium Makhana (Jumbo 6 Suta)',
        slug: 'makhana-grade-a-fox-nuts',
        mode: 'retail',
        sizeLabel: '1 kg Best Value',
        unitPrice: 1599,
        quantity: 1,
        totalPrice: 1599,
        image: '/images/promo-makhana-899.webp',
      }
      existing.push(cartItem)
      localStorage.setItem('nt_cart', JSON.stringify(existing))
      window.dispatchEvent(new Event('nt_cart_updated'))
      router.push('/checkout')
    } catch {
      router.push('/checkout')
    }
  }

  const [addedId, setAddedId] = useState<string | null>(null)
  const bestsellers = PRODUCTS.filter((p) => p.isFeatured).slice(0, 4)
  const featuredPicks = PRODUCTS.slice(4, 8)

  const getDefaultVariant = (product: Product) =>
    product.variants?.find((v) => v.sizeG >= 500) ?? product.variants?.[0]

  const handleAddToCart = (product: Product) => {
    try {
      const existing = JSON.parse(localStorage.getItem('nt_cart') || '[]')
      const defaultVariant = getDefaultVariant(product)
      const unitPrice = defaultVariant ? defaultVariant.retailPrice : product.retailPrice
      const sizeLabel = defaultVariant ? defaultVariant.label : '1 kg'
      existing.push({
        id: product.id,
        name: product.name,
        slug: product.slug,
        mode: 'retail',
        sizeLabel,
        unitPrice,
        quantity: 1,
        totalPrice: unitPrice,
        image: product.image || '/images/makhana-pouch-250g.webp',
      })
      localStorage.setItem('nt_cart', JSON.stringify(existing))
      window.dispatchEvent(new Event('nt_cart_updated'))
      trackMetaEvent('AddToCart', {
        content_ids: [product.id],
        content_name: product.name,
        content_type: 'product',
        value: unitPrice,
        currency: 'INR',
        num_items: 1,
      })
      setAddedId(product.id)
      setTimeout(() => setAddedId(null), 1800)
    } catch {
      // Ignore storage errors
    }
  }

  const slide = SLIDES[currentSlide]

  return (
    <div className="w-full pt-16 lg:pt-20 bg-white overflow-hidden select-none">
      {/* ─── 1. Scrolling Announcement Ticker ─── */}
      <div className="bg-[#0F1828] text-[#EAE5D9] h-8 sm:h-9 min-h-[32px] sm:min-h-[36px] flex items-center border-b border-[#C9A45C]/30 text-[11px] sm:text-xs tracking-wide overflow-hidden shadow-xs">
        <div className="animate-marquee flex items-center gap-8 sm:gap-10 whitespace-nowrap shrink-0">
          <span className="flex items-center gap-1.5 shrink-0">
            <span className="font-semibold text-white">Free Shipping at ₹1,500+</span> (₹999+ for NutyTales Card Members)
          </span>
          <span className="text-[#C9A45C] shrink-0">✦</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <span>NutyTales Card (₹499 / 4 mo):</span>
            <span className="font-mono font-bold bg-[#C9A45C] text-[#0F1828] px-1.5 py-0.5 rounded text-[10px]">10% OFF</span>
            <span>Every Order + ₹250 Bonus on ₹2,200+</span>
          </span>
          <span className="text-[#C9A45C] shrink-0">✦</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <span>Mithila Jumbo Makhana (6 Suta):</span>
            <span className="text-[#C9A45C] font-bold">₹1,599 / kg</span>
          </span>
          <span className="text-[#C9A45C] shrink-0">✦</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <span className="text-emerald-400">✓</span> 100% Certified Single-Origin Kashmir &amp; Mithila Harvest · FSSAI Certified
          </span>
          <span className="text-[#C9A45C] shrink-0">✦</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <span className="font-semibold text-white">Free Shipping at ₹1,500+</span> (₹999+ for NutyTales Card Members)
          </span>
          <span className="text-[#C9A45C] shrink-0">✦</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <span>NutyTales Card (₹499 / 4 mo):</span>
            <span className="font-mono font-bold bg-[#C9A45C] text-[#0F1828] px-1.5 py-0.5 rounded text-[10px]">10% OFF</span>
            <span>Every Order + ₹250 Bonus on ₹2,200+</span>
          </span>
        </div>
      </div>

      {/* ─── 2. Compact Hero Carousel ─── */}
      <section
        className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-2"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className={`relative rounded-2xl overflow-hidden border border-stone-200/80 shadow-xs bg-gradient-to-br ${slide.bgGradient} transition-colors duration-700 min-h-[160px] sm:min-h-[200px] lg:min-h-[220px] flex items-center`}
        >
          <div
            key={slide.id}
            className="w-full grid grid-cols-12 gap-3 sm:gap-6 items-center p-4 sm:px-14 sm:py-5 lg:px-16 lg:py-6 relative z-10"
          >
            <div className="col-span-7 space-y-1.5 sm:space-y-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${slide.tagColor}`}>
                  {slide.tag}
                </span>
                {slide.discountBadge && (
                  <span className="px-2 py-0.5 rounded-full bg-[#17233B] text-[#F3E5C8] text-[9px] font-bold uppercase tracking-wider">
                    {slide.discountBadge}
                  </span>
                )}
              </div>

              <div>
                <p className="text-[9px] sm:text-[11px] uppercase tracking-[0.15em] text-[#8B6D3B] font-bold line-clamp-1">
                  {slide.title}
                </p>
                <h1 className="font-serif text-base sm:text-2xl lg:text-[28px] font-bold text-[#17233B] tracking-tight leading-tight line-clamp-1">
                  {slide.highlight}
                </h1>
              </div>

              <p className="text-xs text-stone-600 line-clamp-1 max-w-lg hidden sm:block">
                {slide.description}
              </p>

              <div className="flex items-center gap-2 pt-0.5">
                {slide.primaryCtaAction === 'checkout' ? (
                  <button
                    type="button"
                    onClick={handleInstantBuyMakhana}
                    className="h-8 sm:h-9 px-3 sm:px-4 rounded-lg bg-[#17233B] hover:bg-[#203050] text-[#F3E5C8] font-bold text-[10px] sm:text-xs uppercase tracking-wider transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{slide.primaryCtaText}</span>
                    <span>→</span>
                  </button>
                ) : (
                  <Link
                    href={slide.primaryCtaHref || '/shop'}
                    className="h-8 sm:h-9 px-3 sm:px-4 rounded-lg bg-[#17233B] hover:bg-[#203050] text-[#F3E5C8] font-bold text-[10px] sm:text-xs uppercase tracking-wider transition-colors flex items-center gap-1.5"
                  >
                    <span>{slide.primaryCtaText}</span>
                    <span>→</span>
                  </Link>
                )}

                <Link
                  href={slide.secondaryCtaHref}
                  className="h-8 sm:h-9 px-3 sm:px-4 rounded-lg bg-white hover:bg-stone-50 text-stone-800 font-bold text-[10px] sm:text-xs uppercase tracking-wider border border-stone-300 transition-colors hidden sm:flex items-center"
                >
                  {slide.secondaryCtaText}
                </Link>
              </div>
            </div>

            <div className="col-span-5 flex items-center justify-center">
              <div className="relative w-full aspect-square max-h-[115px] sm:max-h-[160px] lg:max-h-[180px] flex items-center justify-center">
                <Image
                  src={slide.image}
                  alt={slide.alt}
                  fill
                  sizes="(max-width: 640px) 120px, 200px"
                  className="object-contain p-1"
                  priority={currentSlide === 0}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={goToPrevSlide}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-stone-700 border border-stone-200/80 shadow-xs hidden sm:flex items-center justify-center text-xs cursor-pointer z-20"
            aria-label="Previous Slide"
          >
            ←
          </button>
          <button
            type="button"
            onClick={goToNextSlide}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-stone-700 border border-stone-200/80 shadow-xs hidden sm:flex items-center justify-center text-xs cursor-pointer z-20"
            aria-label="Next Slide"
          >
            →
          </button>

          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-20 bg-white/90 px-2.5 py-1 rounded-full border border-stone-200/80">
            {SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setCurrentSlide(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  currentSlide === idx ? 'w-5 bg-[#17233B]' : 'w-1.5 bg-stone-300'
                }`}
                aria-label={`Go to slide ${idx + 1}`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ─── 3. Bestsellers — Priority Product Shelf (Immediately After Hero) ─── */}
      <section id="bestsellers" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex items-center justify-between pb-4">
          <div>
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#17233B]">
              Bestsellers
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Most-ordered single-origin harvests, ready for immediate dispatch
            </p>
          </div>
          <Link
            href="/shop?filter=bestsellers"
            className="text-xs font-semibold text-[#704B32] hover:text-[#17233B] uppercase tracking-wider"
          >
            Shop All →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {bestsellers.map((product) => {
            const firstVariant = getDefaultVariant(product)
            const price = firstVariant ? firstVariant.retailPrice : product.retailPrice
            const mrp = firstVariant?.mrp ?? product.mrp
            const discountPct = mrp && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0
            const isAdded = addedId === product.id

            return (
              <div
                key={product.id}
                className="group bg-white rounded-2xl border border-stone-200/80 p-3 flex flex-col justify-between hover:shadow-sm transition-shadow"
              >
                <Link href={`/shop/${product.slug}`} className="block">
                  <div className="relative aspect-[4/3] rounded-xl bg-[#FAF8F5] overflow-hidden mb-2 flex items-center justify-center">
                    {discountPct > 0 && (
                      <span className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-full bg-[#17233B] text-[#F3E5C8] text-[10px] font-semibold">
                        {discountPct}% OFF
                      </span>
                    )}
                    <Image
                      src={product.image || '/images/makhana-pouch-250g.webp'}
                      alt={product.name}
                      fill
                      sizes="(max-width: 640px) 50vw, 25vw"
                      className="object-contain p-1.5 group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#704B32] line-clamp-1">
                    {product.origin}
                  </p>
                  <h3 className="font-serif text-sm font-semibold text-[#17233B] mt-0.5 line-clamp-2 leading-snug">
                    {product.name}
                  </h3>
                </Link>

                <div className="mt-2 pt-2 border-t border-stone-100 space-y-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-base font-bold text-[#17233B]">
                      ₹{price.toLocaleString('en-IN')}
                    </span>
                    {mrp && mrp > price && (
                      <span className="text-xs text-stone-400 line-through">
                        ₹{mrp.toLocaleString('en-IN')}
                      </span>
                    )}
                    {firstVariant && (
                      <span className="text-[11px] text-stone-500 ml-auto">
                        {firstVariant.label}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleAddToCart(product)}
                    className={`w-full py-2 rounded-xl text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                      isAdded
                        ? 'bg-emerald-700 text-white'
                        : 'bg-[#17233B] hover:bg-[#203050] text-[#F3E5C8]'
                    }`}
                  >
                    {isAdded ? 'Added to Cart ✓' : 'Add to Cart'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* ─── 4. Shop by Category ─── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 border-t border-stone-100">
        <div className="flex items-center justify-between pb-3">
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#17233B]">
            Shop by Category
          </h2>
          <Link
            href="/shop"
            className="text-xs font-semibold text-[#704B32] hover:text-[#17233B] uppercase tracking-wider"
          >
            View All →
          </Link>
        </div>

        <div className="flex overflow-x-auto pb-2 scrollbar-hide snap-x snap-mandatory gap-3 sm:grid sm:grid-cols-3 lg:grid-cols-6">
          {CATEGORY_TILES.map((tile) => (
            <Link
              key={tile.title}
              href={tile.href}
              className={`snap-start flex-shrink-0 w-32 sm:w-auto p-3 rounded-xl border transition-all duration-200 hover:shadow-xs flex flex-col justify-between group ${tile.bgColor}`}
            >
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 mx-auto my-1 flex items-center justify-center">
                <Image
                  src={tile.image}
                  alt={tile.title}
                  fill
                  sizes="(max-width: 640px) 80px, 96px"
                  loading="lazy"
                  quality={75}
                  className="object-contain p-0 group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <div className="text-center mt-2">
                <h3 className="font-semibold text-xs text-[#17233B] leading-tight line-clamp-1">
                  {tile.title}
                </h3>
                <p className="text-[11px] text-stone-500 mt-0.5 line-clamp-1">
                  {tile.subtitle}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ─── 5. Shop by Need ─── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 border-t border-stone-100">
        <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#17233B] pb-3">
          Shop by Need
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { title: 'Daily Nutrition', desc: 'High-oil Mamra almonds & walnuts', href: '/shop?category=almonds' },
            { title: 'Healthy Snacking', desc: 'Roasted & raw 6-Suta makhana', href: '/shop?category=makhana' },
            { title: 'Specialty & Saffron', desc: 'Grade A1 Pampore Mongra & honey', href: '/shop?category=wellness-and-specialty' },
            { title: 'Gifting & Hampers', desc: 'Corporate, wedding & festive boxes', href: '/gifting' },
          ].map((need) => (
            <Link
              key={need.title}
              href={need.href}
              className="p-4 rounded-xl bg-[#FAF8F5] border border-stone-200/80 hover:border-[#C9A45C] transition-colors flex flex-col justify-between min-h-[108px]"
            >
              <div>
                <h3 className="font-serif text-sm sm:text-base font-semibold text-[#17233B]">
                  {need.title}
                </h3>
                <p className="text-xs text-stone-600 mt-1">{need.desc}</p>
              </div>
              <span className="text-xs font-semibold text-[#704B32] mt-3 inline-block">
                Explore →
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ─── 6. Featured Harvest Picks (Additional Purchasable SKUs) ─── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 border-t border-stone-100">
        <div className="flex items-center justify-between pb-4">
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#17233B]">
            Popular Harvest Picks
          </h2>
          <Link
            href="/shop"
            className="text-xs font-semibold text-[#704B32] hover:text-[#17233B] uppercase tracking-wider"
          >
            Full Catalog →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {featuredPicks.map((product) => {
            const firstVariant = getDefaultVariant(product)
            const price = firstVariant ? firstVariant.retailPrice : product.retailPrice
            const mrp = firstVariant?.mrp ?? product.mrp
            const isAdded = addedId === product.id

            return (
              <div
                key={product.id}
                className="group bg-white rounded-2xl border border-stone-200/80 p-3 sm:p-4 flex flex-col justify-between hover:shadow-sm transition-shadow"
              >
                <Link href={`/shop/${product.slug}`} className="block">
                  <div className="relative aspect-square rounded-xl bg-[#FAF8F5] overflow-hidden mb-3 flex items-center justify-center">
                    <Image
                      src={product.image || '/images/makhana-pouch-250g.webp'}
                      alt={product.name}
                      fill
                      sizes="(max-width: 640px) 50vw, 25vw"
                      className="object-contain p-3 group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#704B32] line-clamp-1">
                    {product.category}
                  </p>
                  <h3 className="font-serif text-sm sm:text-base font-semibold text-[#17233B] mt-0.5 line-clamp-2 leading-snug">
                    {product.name}
                  </h3>
                </Link>

                <div className="mt-3 pt-3 border-t border-stone-100 space-y-2.5">
                  <div className="flex items-baseline gap-2">
                    <span className="text-base font-bold text-[#17233B]">
                      ₹{price.toLocaleString('en-IN')}
                    </span>
                    {mrp && mrp > price && (
                      <span className="text-xs text-stone-400 line-through">
                        ₹{mrp.toLocaleString('en-IN')}
                      </span>
                    )}
                    {firstVariant && (
                      <span className="text-[11px] text-stone-500 ml-auto">
                        {firstVariant.label}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleAddToCart(product)}
                    className={`w-full py-2 rounded-xl text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                      isAdded
                        ? 'bg-emerald-700 text-white'
                        : 'bg-[#17233B] hover:bg-[#203050] text-[#F3E5C8]'
                    }`}
                  >
                    {isAdded ? 'Added ✓' : 'Add to Cart'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* ─── 7. Harvest & Origin Story ─── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 border-t border-stone-100">
        <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#17233B] pb-3">
          Sourced Directly From Origin
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link
            href="/shop?origin=Kashmir%2C+India"
            className="p-4 rounded-xl bg-[#FAF7F2] border border-stone-200/80 hover:border-[#C9A45C] transition-colors"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#704B32]">
              Budgam &amp; Pampore
            </p>
            <h3 className="font-serif text-base font-semibold text-[#17233B] mt-1">
              Kashmir Valley Orchards
            </h3>
            <p className="text-xs text-stone-600 mt-1">
              Paper-shell Kagzi walnuts, high-oil Mamra almonds, and Grade A1 Mongra saffron.
            </p>
          </Link>
          <Link
            href="/shop?category=makhana"
            className="p-4 rounded-xl bg-[#FAF7F2] border border-stone-200/80 hover:border-[#C9A45C] transition-colors"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#704B32]">
              Darbhanga &amp; Mithila
            </p>
            <h3 className="font-serif text-base font-semibold text-[#17233B] mt-1">
              Mithila Wetland Farms
            </h3>
            <p className="text-xs text-stone-600 mt-1">
              Sun-popped 6-Suta jumbo lotus seeds, hand-graded and nitrogen-sealed for crunch.
            </p>
          </Link>
          <Link
            href="/shop"
            className="p-4 rounded-xl bg-[#FAF7F2] border border-stone-200/80 hover:border-[#C9A45C] transition-colors"
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#704B32]">
              Ladakh &amp; High-Altitude
            </p>
            <h3 className="font-serif text-base font-semibold text-[#17233B] mt-1">
              Mountain Dried Fruits
            </h3>
            <p className="text-xs text-stone-600 mt-1">
              Wild Halman apricots, Afghan anjeer, and naturally sweet sun-dried raisins.
            </p>
          </Link>
        </div>

        {/* Harvest & Packing Videos */}
        <div className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#704B32] mb-3">
            From Our Orchards &amp; Packing House
          </p>
          <div className="flex overflow-x-auto pb-2 scrollbar-hide snap-x snap-mandatory gap-3 sm:grid sm:grid-cols-4">
            <div className="snap-start flex-shrink-0 w-44 sm:w-auto rounded-xl overflow-hidden border border-stone-200/80 bg-black aspect-[9/16]">
              <video
                src={encodeURI('/videos/WhatsApp Video 2026-11-30 at 14.14.19.mp4')}
                controls
                playsInline
                preload="metadata"
                className="w-full h-full object-cover"
              />
            </div>
            {[1, 2, 3, 4, 5, 6, 7].map((num) => (
              <div
                key={num}
                className="snap-start flex-shrink-0 w-44 sm:w-auto rounded-xl overflow-hidden border border-stone-200/80 bg-black aspect-[9/16]"
              >
                <video
                  src={encodeURI(`/videos/WhatsApp Video 2026-11-30 at 14.14.19 (${num}).mp4`)}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 8. Gifting & Wholesale ─── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 border-t border-stone-100">
        <div className="flex items-center justify-between pb-4">
          <div>
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#17233B]">
              Gifting &amp; Occasions
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Curated hampers for corporate milestones, weddings, and family celebrations
            </p>
          </div>
          <Link
            href="/gifting"
            className="text-xs font-semibold text-[#704B32] hover:text-[#17233B] uppercase tracking-wider"
          >
            Explore Gifting →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link
            href="/gifting"
            className="p-5 rounded-2xl bg-[#FAF7F2] border border-stone-200/80 hover:border-[#C9A45C] transition-colors flex flex-col justify-between"
          >
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#704B32]">
                Corporate
              </span>
              <h3 className="font-serif text-base font-semibold text-[#17233B] mt-1">
                Executive &amp; Festive Hampers
              </h3>
              <p className="text-xs text-stone-600 mt-1">
                Custom branding, GST invoicing, and pan-India multi-address dispatch.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#17233B] mt-4 inline-block">
              View Corporate Gifting →
            </span>
          </Link>

          <Link
            href="/weddings"
            className="p-5 rounded-2xl bg-[#FAF7F2] border border-stone-200/80 hover:border-[#C9A45C] transition-colors flex flex-col justify-between"
          >
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#704B32]">
                Weddings
              </span>
              <h3 className="font-serif text-base font-semibold text-[#17233B] mt-1">
                Bespoke Trousseau &amp; Favors
              </h3>
              <p className="text-xs text-stone-600 mt-1">
                Handcrafted Kashmiri boxes filled with saffron, Mamra almonds, and figs.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#17233B] mt-4 inline-block">
              View Wedding Collection →
            </span>
          </Link>

          <Link
            href="/wholesale"
            className="p-5 rounded-2xl bg-[#FAF7F2] border border-stone-200/80 hover:border-[#C9A45C] transition-colors flex flex-col justify-between"
          >
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#704B32]">
                Wholesalers
              </span>
              <h3 className="font-serif text-base font-semibold text-[#17233B] mt-1">
                Bulk Sacks &amp; White-Labelling
              </h3>
              <p className="text-xs text-stone-600 mt-1">
                5 kg to 100 kg+ origin-direct pricing with private-label packaging.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#17233B] mt-4 inline-block">
              Open Wholesale Catalog →
            </span>
          </Link>
        </div>
      </section>

      {/* ─── 9. NutyTales Card (Clear Benefits Showcase) ─── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="rounded-2xl border border-[#C9A45C]/40 bg-[#0B3527] text-[#F6EFE2] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl overflow-hidden bg-white p-0.5 border border-[#D4AF37]/60 shrink-0">
                <Image
                  src="/images/logo.jpg"
                  alt="NutyTales Logo"
                  width={44}
                  height={44}
                  className="object-contain w-full h-full"
                />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-serif text-lg sm:text-xl font-semibold text-[#F6EFE2]">
                    NutyTales Card
                  </h3>
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#E6C770] font-semibold">
                    ₹499 · Valid 4 Months
                  </span>
                </div>
                <p className="text-xs text-[#EAE5D9] mt-0.5">
                  Built for regular households — pays for itself on your very first order.
                </p>
              </div>
            </div>

            <Link
              href="/shop"
              className="px-4 py-2.5 rounded-xl bg-[#F5EFE2] hover:bg-white text-[#0B3527] text-xs font-bold uppercase tracking-wider shrink-0 transition-colors"
            >
              Get NutyTales Card →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10 text-xs">
            <div className="bg-white/5 rounded-xl p-3">
              <p className="font-semibold text-[#E6C770]">10% OFF Every Order</p>
              <p className="text-[#EAE5D9]/80 mt-0.5">Instant upfront discount on all orders for 4 months</p>
            </div>
            <div className="bg-white/5 rounded-xl p-3">
              <p className="font-semibold text-[#E6C770]">Free Shipping Above ₹999</p>
              <p className="text-[#EAE5D9]/80 mt-0.5">Lower ₹999 threshold (vs ₹1,500+ for non-members)</p>
            </div>
            <div className="bg-white/5 rounded-xl p-3">
              <p className="font-semibold text-[#E6C770]">₹250 Joining Bonus</p>
              <p className="text-[#EAE5D9]/80 mt-0.5">Extra ₹250 off on Order 1 when cart is ₹2,200+</p>
            </div>
          </div>
        </div>
      </section>

      {/* ─── 7. Trust & Authenticity ─── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 p-4 sm:p-5 rounded-2xl bg-[#FAF8F5] border border-stone-200/70 text-xs">
          <div>
            <p className="font-semibold text-[#17233B]">FSSAI Certified</p>
            <p className="text-stone-500 mt-0.5">Central Lic. #22724441000048</p>
          </div>
          <div>
            <p className="font-semibold text-[#17233B]">Single-Origin Direct</p>
            <p className="text-stone-500 mt-0.5">Kashmir, Mithila &amp; Ladakh growers</p>
          </div>
          <div>
            <p className="font-semibold text-[#17233B]">Nitrogen-Sealed Freshness</p>
            <p className="text-stone-500 mt-0.5">Lab-tested, zero chemical polishing</p>
          </div>
          <div>
            <p className="font-semibold text-[#17233B]">Express Pan-India Delivery</p>
            <p className="text-stone-500 mt-0.5">Free above ₹1,500 (₹999+ Members)</p>
          </div>
        </div>
      </section>
    </div>
  )
}
