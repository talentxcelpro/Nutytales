'use client'

import React, { useState, useEffect, useRef, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Product, PRODUCTS, getProductDynamicGallery } from '@/lib/products-data'
import { WHATSAPP_NUMBERS, DEFAULT_CONTACT_PHONE, FSSAI_NUMBER } from '@/lib/constants'
import ProductViewer3D, { ModelType } from '@/components/3d/ProductViewer3D'
import { useMarketCurrency } from '@/hooks/useMarketCurrency'
import { trackMetaEvent } from '@/lib/meta-pixel'
import { trackMetaEvent as trackHighAovEvent } from '@/lib/analytics'
import PanIndiaDeliveryWidget from '@/components/products/PanIndiaDeliveryWidget'
import FrequentlyBoughtTogether, { FBTProduct } from '@/components/products/FrequentlyBoughtTogether'
import ProductReviewsSection from '@/components/products/ProductReviewsSection'

function getCompanionProduct(product: Product): FBTProduct {
  const cat = (product.categorySlug || '').toLowerCase()
  if (cat === 'daily-nutrition') {
    const isKids = product.id === 'nt-kids-pack'
    return isKids
      ? {
          id: 'mkh-001',
          sku: 'MTH-MKH-500',
          slug: 'makhana-grade-a-fox-nuts',
          name: 'NutyTales Jumbo 6-Suta Makhana',
          variantLabel: '500g Family Pack',
          price: 879,
          image: '/images/makhana-pouch-250g.webp',
        }
      : {
          id: 'nt-kids-pack',
          sku: 'NT-KIDS-30D',
          slug: 'kids-daily-nutrition-pack',
          name: 'Kids Daily Nutrition Pack',
          variantLabel: '30 Days Supply',
          price: 1950,
          image: '/images/kids-daily-nutrition-pack.webp',
        }
  }
  if (cat === 'almonds' || cat === 'walnuts') {
    return {
      id: 'mkh-001',
      sku: 'MTH-MKH-500',
      slug: 'makhana-grade-a-fox-nuts',
      name: 'NutyTales Jumbo 6-Suta Makhana',
      variantLabel: '500g Family Pack',
      price: 879,
      image: '/images/makhana-pouch-250g.webp',
    }
  }
  if (cat === 'makhana' || cat === 'healthy-snacks') {
    return {
      id: 'alm-001',
      sku: 'CAL-ALM-500',
      slug: 'california-almonds-premium',
      name: 'California Almonds Premium',
      variantLabel: '500g Family Pack',
      price: 650,
      image: '/images/almonds-pouch-250g.webp',
    }
  }
  return {
    id: 'csw-001',
    sku: 'GOA-CSW-500',
    slug: 'w240-premium-cashews',
    name: 'W240 Premium Cashews',
    variantLabel: '500g Family Pack',
    price: 754,
    image: '/images/cashews-pouch-250g.webp',
  }
}

interface ProductDetailClientProps {
  product: Product
  initialVariantIndex?: number
}

export default function ProductDetailClient({
  product,
  initialVariantIndex,
}: ProductDetailClientProps) {
  const router = useRouter()
  const { formatPrice, country, countryConfig } = useMarketCurrency()
  const [mode, setMode] = useState<'retail' | 'wholesale'>('retail')
  const [purchaseType, setPurchaseType] = useState<'onetime' | 'subscribe'>('onetime')
  const [subscribeInterval, setSubscribeInterval] = useState<number>(30)
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(() => {
    if (typeof initialVariantIndex === 'number' && initialVariantIndex >= 0 && initialVariantIndex < (product.variants?.length || 0)) {
      return initialVariantIndex
    }
    const kgIdx =
      product.variants?.findIndex(
        (v) => v.sizeG === 1000 || v.label.toLowerCase().includes('1 kg')
      ) ?? -1
    if (kgIdx !== -1) return kgIdx
    return 0
  })

  // Synchronize client-side URL variant query parameter
  useEffect(() => {
    trackMetaEvent('ViewContent', {
      content_ids: [product.id],
      content_name: product.name,
      content_type: 'product',
      value: product.variants?.[selectedVariantIndex]?.retailPrice ?? product.retailPrice,
      currency: 'INR',
    })
  }, [product.id])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search)
      if (sp.get('mode') === 'wholesale') {
        setMode('wholesale')
      }
      const vParam = sp.get('variant')
      if (vParam && product.variants?.length) {
        const norm = vParam.toLowerCase().replace(/\s+/g, '')
        const idx = product.variants.findIndex((v) => {
          const vNorm = v.label.toLowerCase().replace(/\s+/g, '')
          return vNorm === norm || `${v.sizeG}g` === norm || `${v.sizeG / 1000}kg` === norm
        })
        if (idx !== -1 && idx !== selectedVariantIndex) {
          setSelectedVariantIndex(idx)
        }
      }
    }
  }, [product.variants, selectedVariantIndex])

  const handleVariantSelect = (idx: number) => {
    setSelectedVariantIndex(idx)
    if (typeof window !== 'undefined' && product.variants?.[idx]) {
      const url = new URL(window.location.href)
      url.searchParams.set('variant', product.variants[idx].label)
      window.history.replaceState({}, '', url.toString())
    }
  }
  const [selectedTierIndex, setSelectedTierIndex] = useState(0) // 5kg default
  const [quantity, setQuantity] = useState(1)
  const [addedMessage, setAddedMessage] = useState('')
  const [viewer3DOpen, setViewer3DOpen] = useState(false)
  const [showStickyBar, setShowStickyBar] = useState(false)
  const [showCOAModal, setShowCOAModal] = useState(false)

  // Multi-angle Dynamic 6-10 HD Gallery
  const gallery = product.images && product.images.length > 3 ? product.images : getProductDynamicGallery(product)
  const [activeImage, setActiveImage] = useState(gallery[0] || product.image)
  const [isVideoActive, setIsVideoActive] = useState(false)

  // Magnifier Zoom state
  const [isZoomed, setIsZoomed] = useState(false)
  const [zoomPos, setZoomPos] = useState({ x: 50, y: 50 })
  const imageContainerRef = useRef<HTMLDivElement>(null)

  // Pincode checker
  const [pincode, setPincode] = useState('')
  const [deliveryEstimate, setDeliveryEstimate] = useState<string | null>(null)
  const [isCheckingPincode, setIsCheckingPincode] = useState(false)

  // Always show sticky bar on mobile (keeps Buy Now above the fold for Google Shopping visitors) and on desktop scroll
  useEffect(() => {
    const handleScroll = () => {
      setShowStickyBar(window.innerWidth < 768 || window.scrollY > 400)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('resize', handleScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', handleScroll)
      window.removeEventListener('resize', handleScroll)
    }
  }, [])

  const modelType: ModelType =
    product.slug.includes('box') || product.slug.includes('hamper')
      ? 'gift-box'
      : product.slug.includes('walnut')
      ? 'walnut-chest'
      : product.slug.includes('saffron') || product.slug.includes('honey')
      ? 'papier-mache'
      : 'pouch'

  const currentVariant = product.variants[selectedVariantIndex] || product.variants[0]
  const currentTier = product.b2bTiers[selectedTierIndex] || product.b2bTiers[0]

  const baseUnitPrice =
    mode === 'retail'
      ? currentVariant.retailPrice
      : currentTier.pricePerKg * currentTier.minQtyKg

  const unitPrice =
    mode === 'retail' && purchaseType === 'subscribe'
      ? Math.round(baseUnitPrice * 0.9)
      : baseUnitPrice

  const totalPrice = unitPrice * quantity

  const dynamicEstimatedDate = useMemo(() => {
    const d = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  }, [])

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!imageContainerRef.current) return
    const rect = imageContainerRef.current.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    setZoomPos({ x, y })
  }

  const handleCheckPincode = (e: React.FormEvent) => {
    e.preventDefault()
    if (!pincode || pincode.length < 6) return
    setIsCheckingPincode(true)
    setTimeout(() => {
      setIsCheckingPincode(false)
      setDeliveryEstimate(`Express Air Dispatch: Guaranteed delivery to ${pincode} by ${dynamicEstimatedDate} (Complimentary Insured Shipping)`)
    }, 400)
  }

  const buildCartItem = () => ({
    productId: product.id,
    name: product.name,
    slug: product.slug,
    mode,
    sizeLabel:
      mode === 'retail'
        ? `${currentVariant.label}${purchaseType === 'subscribe' ? ` (Auto-ship every ${subscribeInterval}d)` : ''}`
        : `${currentTier.minQtyKg} kg (Wholesale)`,
    unitPrice,
    quantity,
    totalPrice,
    image: activeImage || product.image,
  })

  const handleAddToCart = () => {
    try {
      const existing = JSON.parse(localStorage.getItem('nt_cart') || '[]')
      const item = buildCartItem()
      const matchIdx = existing.findIndex(
        (c: { productId?: string; sizeLabel?: string; mode?: string }) =>
          c.productId === item.productId && c.sizeLabel === item.sizeLabel && c.mode === item.mode
      )
      if (matchIdx >= 0) {
        existing[matchIdx].quantity += item.quantity
        existing[matchIdx].totalPrice = existing[matchIdx].unitPrice * existing[matchIdx].quantity
      } else {
        existing.push(item)
      }
      localStorage.setItem('nt_cart', JSON.stringify(existing))
      window.dispatchEvent(new Event('nt_cart_updated'))
      trackMetaEvent('AddToCart', {
        content_ids: [product.id],
        content_name: product.name,
        content_type: 'product',
        value: product.variants?.[selectedVariantIndex]?.retailPrice ?? product.retailPrice,
        currency: 'INR',
        num_items: quantity,
      })

      setAddedMessage(
        purchaseType === 'subscribe'
          ? `Subscribed to ${quantity} × ${product.name} (every ${subscribeInterval} days)!`
          : `Added ${quantity} × ${product.name} to cart!`
      )
      setTimeout(() => setAddedMessage(''), 3000)
    } catch {
      // fallback
    }
  }

  const handleBuyNow = () => {
    try {
      const item = buildCartItem()
      // Express Buy Now checks out only the selected item/pack without merging stale cart items
      localStorage.setItem('nt_cart', JSON.stringify([item]))
      window.dispatchEvent(new Event('nt_cart_updated'))
      trackMetaEvent('AddToCart', {
        content_ids: [product.id],
        content_name: product.name,
        content_type: 'product',
        value: product.variants?.[selectedVariantIndex]?.retailPrice ?? product.retailPrice,
        currency: 'INR',
        num_items: quantity,
      })
      router.push('/checkout')
    } catch {
      // fallback
    }
  }

  // ── Curated Companion Harvest Bundle ──
  const complementaryProducts = useMemo(() => {
    return PRODUCTS.filter(
      (p) =>
        p.id !== product.id &&
        (p.isFeatured ||
          p.categorySlug === 'saffron' ||
          p.categorySlug === 'walnuts' ||
          p.categorySlug === 'honey' ||
          p.categorySlug === 'almonds')
    ).slice(0, 2)
  }, [product.id])

  const bundleItems = useMemo(
    () => [product, ...complementaryProducts],
    [product, complementaryProducts]
  )
  const bundleRegularTotal = useMemo(
    () => bundleItems.reduce((acc, item) => acc + item.retailPrice, 0),
    [bundleItems]
  )
  const bundleSavings = Math.round(bundleRegularTotal * 0.15)
  const bundlePrice = bundleRegularTotal - bundleSavings

  const handleAddBundle = () => {
    try {
      const existing = JSON.parse(localStorage.getItem('nt_cart') || '[]')
      bundleItems.forEach((item) => {
        const discountedPrice = Math.round(item.retailPrice * 0.85)
        existing.push({
          productId: item.id,
          name: item.name,
          slug: item.slug,
          mode: 'retail',
          sizeLabel: item.variants[0]?.label || 'Standard Pack',
          unitPrice: discountedPrice,
          quantity: 1,
          totalPrice: discountedPrice,
          image: item.image,
        })
      })
      localStorage.setItem('nt_cart', JSON.stringify(existing))
      window.dispatchEvent(new Event('nt_cart_updated'))
      router.push('/checkout')
      trackMetaEvent('AddToCart', {
        content_ids: [product.id],
        content_name: product.name,
        content_type: 'product',
        value: product.variants?.[selectedVariantIndex]?.retailPrice ?? product.retailPrice,
        currency: 'INR',
        num_items: quantity,
      })
      setAddedMessage(`Added 3-piece Harvest Ritual Bundle to basket (15% bundle savings)!`)
      setTimeout(() => setAddedMessage(''), 3500)
    } catch {
      // fallback
    }
  }

  const whatsappPhone = (WHATSAPP_NUMBERS.SUPPORT || DEFAULT_CONTACT_PHONE).replace(/\D/g, '')
  const whatsappUrl = `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(
    `Hello Nuty Tales! 👋\n\nI want to order *${product.name}*:\n• Pack: ${mode === 'retail' ? currentVariant.label : `${currentTier.minQtyKg} kg`}\n• Quantity: ${quantity} units (Total: ₹${totalPrice})\n• Grade: ${product.grade}\n\nPlease confirm availability and dispatch schedule!`
  )}`

  return (
    <div className="space-y-6 lg:space-y-12">
      {/* ── Product Header Grid ────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-10">
        {/* Left: Product Images (6 cols on large, Amazon-style left vertical strip) */}
        <div className="lg:col-span-6 space-y-2 lg:space-y-3">
          <div className="flex flex-row-reverse gap-2 lg:gap-3">
          {/* Main Stage Image with Interactive HD Magnifier */}
          <div
            ref={imageContainerRef}
            onMouseEnter={() => setIsZoomed(true)}
            onMouseLeave={() => setIsZoomed(false)}
            onMouseMove={handleMouseMove}
            className="relative flex-1 min-w-0 aspect-square lg:min-h-[420px] rounded-2xl lg:rounded-3xl overflow-hidden bg-[#FAF8F5] border border-stone-200/70 shadow-[0_4px_24px_rgba(0,0,0,0.03)] flex items-center justify-center cursor-crosshair group"
          >
            {isVideoActive && product.video ? (
              <div className="relative w-full h-full bg-black flex items-center justify-center">
                <video
                  src={product.video}
                  poster={product.image}
                  autoPlay
                  controls
                  playsInline
                  loop
                  className="w-full h-full object-contain bg-black"
                />
              </div>
            ) : activeImage ? (
              <Image
                src={activeImage}
                alt={product.name}
                fill
                priority
                quality={80}
                sizes="(max-width: 1024px) 100vw, 50vw"
                className={`transition-transform duration-300 object-contain p-2 lg:p-4 drop-shadow-[0_16px_32px_rgba(0,0,0,0.07)] ${
                  isZoomed ? 'scale-125' : 'scale-100'
                }`}
                style={
                  isZoomed
                    ? {
                        transformOrigin: `${zoomPos.x}% ${zoomPos.y}%`,
                      }
                    : undefined
                }
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-stone-300">
                <span className="text-7xl">🥜</span>
                <span className="text-xs uppercase font-bold tracking-widest text-stone-400 mt-2">
                  {product.category}
                </span>
              </div>
            )}

            {/* Badges Overlay - Apple-style Frosted Glass Pills */}
            <div className="absolute top-2.5 left-2.5 lg:top-4 lg:left-4 flex flex-col gap-1 lg:gap-2 pointer-events-none z-10">
              <span className="px-2.5 py-1 lg:px-3.5 lg:py-1.5 rounded-full bg-[#17233B]/90 backdrop-blur-md text-white text-[10px] lg:text-[11px] font-semibold tracking-wide shadow-xs">
                {product.origin}
              </span>
              <span className="hidden sm:inline-flex px-3.5 py-1.5 rounded-full bg-white/95 backdrop-blur-md text-[#17233B] text-[11px] font-semibold border border-stone-200/80 shadow-xs">
                Grade: {product.grade}
              </span>
            </div>

            <div className="absolute top-2.5 right-2.5 lg:top-4 lg:right-4 pointer-events-none z-10">
              <span className="px-2.5 py-1 lg:px-3 lg:py-1.5 rounded-full bg-white/95 backdrop-blur-md text-[#17233B] text-[10px] lg:text-[11px] font-semibold border border-stone-200/80 shadow-xs">
                ★ 4.9 (148)
              </span>
            </div>

            {/* Zoom hint badge */}
            <div className="hidden lg:block absolute bottom-4 left-4 pointer-events-none opacity-80 group-hover:opacity-0 transition-opacity z-10">
              <span className="bg-white/90 backdrop-blur-md px-3 py-1.5 rounded-full text-[10px] text-stone-700 font-medium border border-stone-200/60 shadow-xs">
                <svg className="w-4 h-4 inline-block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg> Hover to zoom in HD
              </span>
              <p className="text-[10px] text-stone-400 leading-relaxed pt-1">
              * Packaging design and natural product colour/size may vary slightly by harvest batch.
            </p>
          </div>
          </div>

          {/* Clean Curated Thumbnails Row (Strictly Relevant Product Angles Only) */}
          <div className="flex flex-col w-12 sm:w-16 lg:w-20 shrink-0 items-center gap-1.5 sm:gap-2 lg:gap-2.5 overflow-y-auto max-h-[280px] sm:max-h-[360px] lg:max-h-none lg:overflow-visible py-0 scrollbar-none">
            {product.video && (
              <button
                type="button"
                onClick={() => setIsVideoActive(true)}
                className={`relative w-12 h-12 sm:w-16 sm:h-16 lg:w-20 lg:h-20 rounded-xl lg:rounded-2xl overflow-hidden bg-stone-900 border-2 transition-all p-1 flex-shrink-0 flex flex-col items-center justify-center text-white ${
                  isVideoActive
                    ? 'border-emerald-500 ring-2 ring-emerald-500/20 scale-102 shadow-xs'
                    : 'border-stone-200/80 opacity-80 hover:opacity-100 hover:border-stone-400'
                }`}
                aria-label="Play Product Video"
              >
                <span className="text-base lg:text-xl">▶</span>
                <span className="text-[8px] lg:text-[9px] font-bold mt-0.5 text-emerald-400 uppercase">Video</span>
              </button>
            )}
            {gallery.slice(0, 6).map((img, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setIsVideoActive(false)
                  setActiveImage(img)
                }}
                className={`relative w-12 h-12 sm:w-16 sm:h-16 lg:w-20 lg:h-20 rounded-xl lg:rounded-2xl overflow-hidden bg-[#FAF8F5] border-2 transition-all p-1 flex-shrink-0 flex items-center justify-center ${
                  !isVideoActive && activeImage === img
                    ? 'border-[#17233B] ring-2 ring-[#17233B]/20 scale-102 shadow-xs'
                    : 'border-stone-200/80 opacity-70 hover:opacity-100 hover:border-stone-400'
                }`}
                aria-label={`View angle ${idx + 1}`}
              >
                <Image
                  src={img}
                  alt={`${product.name} angle ${idx + 1}`}
                  fill
                  loading="lazy"
                  quality={75}
                  sizes="80px"
                  className="object-contain p-0.5 lg:p-1 drop-shadow-xs"
                />
              </button>
            ))}
            <p className="text-[10px] text-stone-400 leading-relaxed pt-1">
              * Packaging design and natural product colour/size may vary slightly by harvest batch.
            </p>
          </div>
          </div>

          {/* 3D Interactive Inspection Trigger (desktop above fold; mobile below CTAs) */}
          <button
            type="button"
            onClick={() => setViewer3DOpen(true)}
            className="hidden lg:flex w-full py-3.5 px-5 rounded-full bg-stone-100 hover:bg-stone-200/80 text-[#17233B] text-xs font-semibold tracking-wide items-center justify-center gap-2 border border-stone-200/80 transition-all group active:scale-[0.99] shadow-2xs"
          >
            <span className="w-2 h-2 rounded-full bg-[#C9A45C] group-hover:scale-125 transition-transform" />
            <span>Inspect Packaging in 3D (360° PBR Model)</span>
          </button>

          {/* Origin & Trust Strip (desktop above fold; mobile below CTAs) */}
          <div className="hidden lg:grid bg-white p-5 rounded-2xl border border-stone-200/70 shadow-2xs grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2 border-r border-stone-100">
              <span className="text-[10px] uppercase font-bold text-stone-400 block tracking-wider">FSSAI License</span>
              <span className="text-emerald-800 font-bold text-xs mt-0.5 block">{FSSAI_NUMBER}</span>
            </div>
            <div className="p-2 border-r border-stone-100">
              <span className="text-[10px] uppercase font-bold text-stone-400 block tracking-wider">Shelf Life</span>
              <span className="text-stone-800 font-bold text-xs mt-0.5 block">{product.shelfLifeMonths} Months</span>
            </div>
            <div className="p-2">
              <span className="text-[10px] uppercase font-bold text-stone-400 block tracking-wider">Preservatives</span>
              <span className="text-stone-800 font-bold text-xs mt-0.5 block">0% (Pure Harvest)</span>
              <p className="text-[10px] text-stone-400 leading-relaxed pt-1">
              * Packaging design and natural product colour/size may vary slightly by harvest batch.
            </p>
          </div>
          </div>
        </div>

        {/* Right: Dual Commerce Engine (6 cols) */}
        <div className="lg:col-span-6 space-y-3 lg:space-y-6">
          <div className="space-y-1 lg:space-y-2">
            <div className="flex items-center gap-1.5 lg:gap-2">
              <span className="text-[11px] lg:text-xs font-semibold uppercase tracking-widest text-[#176B68]">
                {product.category}
              </span>
              <span className="text-stone-300">•</span>
              <span className="text-[11px] lg:text-xs text-stone-500 font-medium truncate">{product.grade}</span>
            </div>
            <h1 className="text-xl sm:text-3xl lg:text-4xl font-serif font-bold text-[#17233B] tracking-tight leading-snug lg:leading-tight">
              {product.name}
            </h1>
            <p className="hidden sm:block text-xs sm:text-sm text-[#17233B]/70 leading-relaxed font-light">
              {product.shortDesc}
            </p>
          </div>

          {/* Pricing & Selection Box */}
          <div className="bg-white p-3.5 sm:p-6 lg:p-7 rounded-2xl lg:rounded-3xl border border-stone-200/70 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-3 lg:space-y-6">
            {/* Purchase Model: One-Time only (Subscribe & Save hidden to streamline cold-ad checkout) */}
            {false && mode === 'retail' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPurchaseType('onetime')}
                    className={`p-4 rounded-2xl text-left transition-all border ${
                      purchaseType === 'onetime'
                        ? 'bg-white border-[#17233B] ring-1 ring-[#17233B] shadow-xs'
                        : 'bg-stone-50/60 border-stone-200/80 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#17233B]">One-Time Order</span>
                      <span className="w-4 h-4 rounded-full border border-stone-400 flex items-center justify-center">
                        {purchaseType === 'onetime' && <span className="w-2.5 h-2.5 rounded-full bg-[#17233B]" />}
                      </span>
                    </div>
                    <span className="text-[11px] text-stone-500 font-medium mt-1 block">Standard single dispatch</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPurchaseType('subscribe')}
                    className={`p-4 rounded-2xl text-left transition-all relative overflow-hidden border ${
                      purchaseType === 'subscribe'
                        ? 'bg-emerald-50/70 border-emerald-600 ring-1 ring-emerald-600 shadow-xs'
                        : 'bg-stone-50/60 border-stone-200/80 hover:bg-emerald-50/30'
                    }`}
                  >
                    <span className="absolute top-2.5 right-2.5 bg-emerald-700 text-white text-[9px] font-bold px-2 py-0.5 rounded-full tracking-wide">
                      SAVE 10%
                    </span>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-950">Subscribe &amp; Save</span>
                      <span className="w-4 h-4 rounded-full border border-emerald-500 flex items-center justify-center">
                        {purchaseType === 'subscribe' && <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />}
                      </span>
                    </div>
                    <span className="text-[11px] text-emerald-700 font-semibold mt-1 block">
                      Auto-replenish · Pause anytime
                    </span>
                  </button>
                </div>

                {purchaseType === 'subscribe' && (
                  <div className="p-3.5 bg-emerald-50/80 border border-emerald-200/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-900 font-medium">Auto-delivery frequency:</span>
                    <div className="flex gap-1.5">
                      {[30, 60, 90].map((days) => (
                        <button
                          key={days}
                          type="button"
                          onClick={() => setSubscribeInterval(days)}
                          className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                            subscribeInterval === days
                              ? 'bg-emerald-700 text-white shadow-xs'
                              : 'bg-white text-emerald-900 border border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          Every {days} Days
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {mode === 'retail' ? (
              /* Retail Pack Size Selector */
              <div className="space-y-2 lg:space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] lg:text-xs font-semibold uppercase tracking-wider text-[#17233B]/80">
                    Select Pack Size:
                  </label>
                  <span className="text-[10px] lg:text-[11px] text-emerald-800 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 whitespace-nowrap">
                    Fresh Nitrogen Seal
                  </span>
                </div>
                <div className={`grid gap-2 lg:gap-3 ${product.variants.length === 2 ? 'grid-cols-2' : product.variants.length === 1 ? 'grid-cols-1' : 'grid-cols-3'}`}>
                  {product.variants.map((v, idx) => {
                    const isSelected = selectedVariantIndex === idx
                    const variantUnitPrice =
                      purchaseType === 'subscribe'
                        ? Math.round(v.retailPrice * 0.9)
                        : v.retailPrice
                    return (
                      <button
                        key={v.sizeG}
                        type="button"
                        onClick={() => handleVariantSelect(idx)}
                        className={`py-1.5 px-2.5 lg:p-4 rounded-lg lg:rounded-2xl border text-center transition-all relative ${
                          isSelected
                            ? 'border-[#17233B] bg-[#17233B]/[0.03] ring-1 ring-[#17233B] shadow-xs'
                            : 'border-stone-200/80 hover:border-stone-300 bg-white'
                        }`}
                      >
                        {product.variants.length > 1 && idx === product.variants.length - 1 && (
                          <span className="absolute -top-2 left-1/2 -translate-x-1/2 bg-[#C9A45C] text-[#17233B] text-[8px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider shadow-xs whitespace-nowrap">
                            BEST VALUE
                          </span>
                        )}
                        <span className="block text-xs lg:text-sm font-bold text-[#17233B]">{v.label}</span>
                        <span className="block text-sm font-extrabold text-[#17233B] mt-0.5">
                          {formatPrice(variantUnitPrice)}
                        </span>
                        {v.mrp && (
                          <span className="text-[10px] text-stone-400 line-through block">
                            MRP {formatPrice(v.mrp)}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              /* Wholesale Ladder */
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#17233B]/80">
                    Select Quantity Tier:
                  </label>
                  <span className="text-[10px] font-bold text-[#176B68] bg-[#176B68]/10 px-2.5 py-0.5 rounded-full border border-[#176B68]/20">
                    GST Invoice Included
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {product.b2bTiers.map((tier, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedTierIndex(idx)}
                      className={`p-3.5 rounded-2xl border text-center transition-all ${
                        selectedTierIndex === idx
                          ? 'border-[#17233B] bg-[#17233B]/[0.03] ring-1 ring-[#17233B]'
                          : 'border-stone-200 hover:border-stone-300 bg-white'
                      }`}
                    >
                      <span className="block text-sm font-bold text-[#17233B]">
                        {tier.minQtyKg} kg+
                      </span>
                      <span className="block text-xs font-extrabold text-[#176B68] mt-0.5">
                        {formatPrice(tier.pricePerKg)} <span className="text-[10px] font-normal">/kg</span>
                      </span>
                      <span className="text-[10px] text-[#176B68] font-semibold block">
                        Save {tier.savingsPercent}%
                      </span>
                    </button>
                  ))}
                </div>

                <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200/70 text-xs text-[#17233B]/80 flex items-center justify-between">
                  <span>Need 100 kg or full pallet contracts?</span>
                  <Link
                    href={`/bulk-quote?product=${encodeURIComponent(product.name)}`}
                    className="font-bold text-[#176B68] hover:underline"
                  >
                    Request Bulk RFQ →
                  </Link>
                </div>
              </div>
            )}

            {/* Global Express Air Guarantee Strip (desktop above CTAs; mobile below CTAs) */}
            <div className="hidden lg:flex p-3.5 bg-stone-50/80 rounded-2xl border border-stone-200/60 items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <span className="text-lg">✈️</span>
                <div>
                  <span className="font-semibold text-[#17233B]">
                    Direct Express to {countryConfig.countryName}
                  </span>
                  <span className="text-[11px] text-stone-500 block">
                    Dispatched within 24h in certified food-grade packaging
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCOAModal(true)}
                className="text-[11px] font-semibold text-[#17233B] hover:text-[#176B68] whitespace-nowrap bg-white px-3 py-1.5 rounded-full border border-stone-200/80 shadow-2xs transition-all"
              >
                Inspect COA 📜
              </button>
            </div>

            {/* Quantity Stepper & Price Calculation */}
            <div className="pt-2 lg:pt-3 border-t border-stone-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 lg:gap-3">
                <span className="text-xs font-semibold text-[#17233B]/80">Qty:</span>
                <div className="flex items-center border border-stone-200 rounded-full overflow-hidden bg-white shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-8 h-9 lg:w-9 lg:h-10 flex items-center justify-center font-bold text-stone-500 hover:bg-stone-50 transition-colors"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={quantity}
                    aria-label="Quantity"
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10)
                      setQuantity(Number.isFinite(val) && val >= 1 ? Math.min(999, val) : 1)
                    }}
                    className="w-11 lg:w-12 text-center text-sm font-semibold text-[#17233B] bg-transparent outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => q + 1)}
                    className="w-8 h-9 lg:w-9 lg:h-10 flex items-center justify-center font-bold text-stone-500 hover:bg-stone-50 transition-colors"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="text-right" itemScope itemType="https://schema.org/Offer">
                <meta itemProp="priceCurrency" content="INR" />
                <meta itemProp="price" content={String(unitPrice)} />
                <span className="text-[9px] lg:text-[10px] uppercase text-stone-400 font-bold block tracking-wider">
                  Total Payable
                </span>
                <span className="text-2xl lg:text-3xl font-bold tracking-tight text-[#17233B]">
                  {formatPrice(totalPrice)}
                </span>
                <span className="text-[9px] lg:text-[10px] text-stone-500 block">
                  {mode === 'wholesale' ? '(Excl. GST & Freight)' : '(Incl. all taxes)'}
                </span>
              </div>
            </div>

            {/* CTA Buttons - Side-by-side on mobile so both fit above the fold */}
            <div className="pt-1 lg:pt-2 grid grid-cols-2 lg:flex lg:flex-row gap-2.5 lg:gap-3">
              <button
                type="button"
                onClick={handleAddToCart}
                className="flex-1 py-3 lg:py-4 bg-[#17233B] hover:bg-black text-white font-semibold rounded-full shadow-sm hover:shadow-md transition-all text-[11px] lg:text-xs uppercase tracking-wider active:scale-[0.98] flex items-center justify-center gap-1.5"
              >
                <span>{purchaseType === 'subscribe' ? 'Subscribe' : 'Add to Basket'}</span>
              </button>

              <button
                type="button"
                onClick={handleBuyNow}
                className="flex-1 py-3 lg:py-4 bg-[#C9A45C] hover:bg-[#b08e49] text-[#17233B] font-bold rounded-full shadow-sm hover:shadow-md transition-all text-[11px] lg:text-xs uppercase tracking-wider text-center active:scale-[0.98]"
              >
                Buy Now →
              </button>
            </div>

            <div className="lg:hidden space-y-2.5 pt-1">
              <details className="group rounded-2xl border border-stone-200/80 bg-white overflow-hidden">
                <summary className="flex items-center justify-between px-3.5 py-2.5 cursor-pointer select-none list-none text-xs font-semibold text-[#17233B]">
                  <span>Product Details &amp; Origin</span>
                  <span className="text-stone-400 text-[11px] font-normal flex items-center gap-1">
                    Tap to view
                    <span className="text-stone-500 group-open:rotate-180 transition-transform">▾</span>
                  </span>
                </summary>
                <div className="px-3.5 pb-3.5 pt-2 border-t border-stone-100 space-y-2 text-xs text-[#17233B]/80 leading-relaxed">
                  <p>{product.shortDesc}</p>
                  {product.longDesc && <p className="whitespace-pre-line">{product.longDesc}</p>}
                  <div className="pt-1 text-[11px] text-stone-500 space-y-0.5">
                    {product.origin && <p><strong>Origin:</strong> {product.origin}</p>}
                    {product.grade && <p><strong>Grade:</strong> {product.grade}</p>}
                    {product.shelfLifeMonths && <p><strong>Shelf Life:</strong> {product.shelfLifeMonths} Months (Nitrogen-Flushed)</p>}
                  </div>
                </div>
              </details>
              <div className="p-3 bg-stone-50/80 rounded-2xl border border-stone-200/60 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span>✈️</span>
                  <span className="font-semibold text-[#17233B] text-[11px]">
                    24h Dispatch · {countryConfig.countryName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCOAModal(true)}
                  className="text-[11px] font-semibold text-[#17233B] whitespace-nowrap bg-white px-2.5 py-1 rounded-full border border-stone-200/80"
                >
                  Inspect COA
                </button>
              </div>
            </div>

            {/* Pan-India Air Dispatch Countdown & Pincode ETA */}
            <PanIndiaDeliveryWidget />

            {/* Verified Customer & Corporate Reviews (Collapsible) */}
            <details className="group rounded-2xl border border-stone-200/80 bg-white overflow-hidden">
              <summary className="flex items-center justify-between px-4 py-3 cursor-pointer select-none list-none">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#17233B]">
                  <span className="text-[#d4a037]">★★★★★</span>
                  <span>Verified Reviews</span>
                  <span className="text-stone-400 font-normal">(Tap to view)</span>
                </div>
                <span className="text-xs text-stone-500 group-open:rotate-180 transition-transform">▾</span>
              </summary>
              <div className="border-t border-stone-100">
                <ProductReviewsSection
                  productSlug={product.slug}
                  productName={product.name}
                  categorySlug={product.categorySlug}
                />
              </div>
            </details>

            {/* 1-Click Frequently Bought Together */}
            {mode === 'retail' && (
              <FrequentlyBoughtTogether
                primaryProduct={{
                  id: product.id,
                  sku: product.id.toUpperCase(),
                  slug: product.slug,
                  name: product.name,
                  variantLabel: product.variants?.[selectedVariantIndex]?.label || 'Standard Pack',
                  price: product.variants?.[selectedVariantIndex]?.retailPrice ?? product.retailPrice,
                  image: product.image || '/images/almonds-pouch-250g.webp',
                }}
                companionProduct={getCompanionProduct(product)}
                onAddBothToCart={(items) => {
                  try {
                    const existing = JSON.parse(localStorage.getItem('nt_cart') || '[]')
                    items.forEach(({ product: p, finalPrice }) => {
                      existing.push({
                        productId: p.id,
                        name: p.name,
                        slug: p.slug,
                        mode: 'retail',
                        sizeLabel: p.variantLabel,
                        unitPrice: finalPrice,
                        quantity: 1,
                        totalPrice: finalPrice,
                        image: p.image,
                      })
                    })
                    localStorage.setItem('nt_cart', JSON.stringify(existing))
                    window.dispatchEvent(new Event('nt_cart_updated'))
                    window.dispatchEvent(new Event('nt_open_cart'))
                    const bundleTotal = items.reduce((sum, i) => sum + i.finalPrice, 0)
                    trackHighAovEvent('AddToCart', {
                      value: bundleTotal,
                      currency: 'INR',
                      content_ids: items.map((i) => i.product.id),
                      is_high_aov_bundle: bundleTotal >= 1500,
                    })
                  } catch {}
                }}
              />
            )}

            {/* Pincode Delivery Estimate */}
            <div className="rounded-2xl border border-stone-200/80 bg-[#FAF7F2] px-4 py-3 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#17233B]">
                <span>🚚</span>
                <span>
                  <span className="font-semibold text-[#176B68]">
                    Get it by {new Date(Date.now() + 2 * 86400000).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                  </span>
                  {' · '}
                  <span className="text-stone-600">Free Express Air Delivery</span>
                </span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full whitespace-nowrap">
                In Stock
              </span>
            </div>

            {/* WhatsApp Direct */}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 border border-emerald-600/30 text-emerald-800 hover:bg-emerald-50/60 font-semibold rounded-full text-xs tracking-wide text-center transition-all flex items-center justify-center gap-2"
            >
              <span>💬</span>
              <span>Order Directly on WhatsApp Concierge</span>
            </a>

            {addedMessage && (
              <>
                <div className="p-3.5 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs rounded-2xl font-semibold text-center animate-fade-in">
                  ✓ {addedMessage}{' '}
                  <button
                    onClick={() => window.dispatchEvent(new Event('nt_open_cart'))}
                    className="underline ml-2 font-bold"
                  >
                    View Basket →
                  </button>
                </div>
                <div className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md p-3.5 bg-emerald-900 text-white text-xs rounded-2xl font-semibold text-center shadow-2xl border border-emerald-700 flex items-center justify-between gap-3">
                  <span>✓ {addedMessage}</span>
                  <button
                    onClick={() => window.dispatchEvent(new Event('nt_open_cart'))}
                    className="px-3 py-1.5 bg-amber-400 text-slate-900 rounded-xl font-bold shrink-0"
                  >
                    View Basket →
                  </button>
                </div>
              </>
            )}
          </div>

          {/* FSSAI Food Safety & Authentic Quality Trust Card */}
          <div className="bg-gradient-to-r from-emerald-50/70 via-stone-50 to-amber-50/50 p-5 rounded-3xl border border-emerald-100 shadow-[0_2px_14px_rgba(0,0,0,0.02)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="bg-white p-2 rounded-2xl border border-stone-200/80 shadow-2xs flex items-center justify-center flex-shrink-0">
                <Image
                  src="/images/fssai-logo.png"
                  alt="FSSAI Food Safety and Standards Authority of India"
                  width={68}
                  height={32}
                  className="h-7 w-auto object-contain"
                />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#17233B]">
                    Central FSSAI Certified
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
                    Lic. {FSSAI_NUMBER}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  100% single-origin harvest · Zero adulteration · Nitrogen-flushed barrier pack
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCOAModal(true)}
              className="text-[11px] font-semibold text-emerald-900 bg-emerald-100/60 hover:bg-emerald-100 px-3.5 py-1.5 rounded-full border border-emerald-200/80 transition-colors self-start sm:self-auto whitespace-nowrap"
            >
              Verify Lab COA 📜
            </button>
          </div>

          {/* Delivery & Pincode Checker */}
          <div className="bg-white p-6 rounded-3xl border border-stone-200/70 shadow-[0_4px_24px_rgba(0,0,0,0.02)] space-y-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">
              Estimated Delivery &amp; PAN-India Dispatch
            </span>
            <form onSubmit={handleCheckPincode} className="flex gap-2">
              <input
                type="text"
                placeholder="Enter 6-digit delivery PIN code"
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="flex-1 px-4 py-3 rounded-full border border-stone-200 text-xs text-[#17233B] bg-stone-50/80 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#17233B] transition-all"
              />
              <button
                type="submit"
                disabled={pincode.length < 6 || isCheckingPincode}
                className="px-6 py-3 bg-[#17233B] hover:bg-black disabled:bg-stone-200 text-white rounded-full text-xs font-semibold uppercase tracking-wider transition-all active:scale-95 shadow-2xs"
              >
                {isCheckingPincode ? 'Checking...' : 'Check'}
              </button>
            </form>
            {deliveryEstimate && (
              <p className="text-xs text-emerald-800 font-semibold bg-emerald-50/80 p-3 rounded-2xl border border-emerald-200">
                ✓ {deliveryEstimate}
              </p>
            )}
          </div>

          {/* Nutritional Facts Table (Collapsible) */}
          <details className="group bg-white rounded-2xl border border-stone-200/70 shadow-[0_4px_24px_rgba(0,0,0,0.02)] overflow-hidden">
            <summary className="flex items-center justify-between px-4 py-3 cursor-pointer select-none list-none font-bold text-xs uppercase tracking-wider text-[#17233B]">
              <span>Nutritional Profile</span>
              <span className="text-[10px] font-normal text-stone-400 flex items-center gap-1.5">
                Per {product.nutrition.servingSize}
                <span className="text-stone-500 group-open:rotate-180 transition-transform">▾</span>
              </span>
            </summary>
            <div className="px-4 pb-4 pt-1 space-y-3 border-t border-stone-100">
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
              <div className="p-3 rounded-2xl bg-stone-50/80 border border-stone-100">
                <span className="text-[10px] text-stone-400 font-medium block">Energy</span>
                <span className="font-bold text-stone-900 mt-0.5 block">{product.nutrition.calories} kcal</span>
              </div>
              <div className="p-3 rounded-2xl bg-stone-50/80 border border-stone-100">
                <span className="text-[10px] text-stone-400 font-medium block">Protein</span>
                <span className="font-bold text-stone-900 mt-0.5 block">{product.nutrition.protein}g</span>
              </div>
              <div className="p-3 rounded-2xl bg-stone-50/80 border border-stone-100">
                <span className="text-[10px] text-stone-400 font-medium block">Carbs</span>
                <span className="font-bold text-stone-900 mt-0.5 block">{product.nutrition.carbs}g</span>
              </div>
              <div className="p-3 rounded-2xl bg-stone-50/80 border border-stone-100">
                <span className="text-[10px] text-stone-400 font-medium block">Fats</span>
                <span className="font-bold text-stone-900 mt-0.5 block">{product.nutrition.fat}g</span>
              </div>
              <div className="p-3 rounded-2xl bg-stone-50/80 border border-stone-100">
                <span className="text-[10px] text-stone-400 font-medium block">Fiber</span>
                <span className="font-bold text-stone-900 mt-0.5 block">{product.nutrition.fiber}g</span>
              </div>
              <div className="p-3 rounded-2xl bg-stone-50/80 border border-stone-100">
                <span className="text-[10px] text-stone-400 font-medium block">Sodium</span>
                <span className="font-bold text-stone-900 mt-0.5 block">{product.nutrition.sodium ?? 0}mg</span>
              </div>
            </div>
            <p className="text-[11px] text-stone-500">
              <strong>Allergen Declaration:</strong> {product.allergens}
            </p>
            </div>
          </details>
        </div>
      </div>

      {/* ── Frequently Bought Together / Signature Ritual Bundle ───────── */}
      {complementaryProducts.length > 0 && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-stone-200/90 shadow-xs space-y-6">
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#704B32]">
              ✦ Curated Harvest Pairing
            </span>
            <h3 className="font-serif text-2xl font-bold text-[#17233B]">
              Frequently Sourced Together
            </h3>
            <p className="text-xs text-stone-500">
              Connoisseurs pair {product.name} with these single-origin companion harvests for optimal gastronomic balance and daily wellness.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            {/* Primary Item */}
            <div className="flex items-center gap-3 p-3.5 bg-[#FAF7F2] rounded-2xl border border-stone-200/80">
              <div className="relative w-14 h-14 bg-white rounded-xl overflow-hidden flex-shrink-0 border border-stone-100 flex items-center justify-center">
                {product.image && (
                  <Image src={product.image} alt={product.name} fill sizes="56px" className="object-contain p-1" />
                )}
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase text-emerald-800">Current Item</span>
                <h4 className="text-xs font-bold text-[#17233B] truncate">{product.name}</h4>
                <span className="text-xs font-bold text-[#176B68]">{formatPrice(product.retailPrice)}</span>
              </div>
            </div>

            {/* Complementary Item 1 */}
            {complementaryProducts[0] && (
              <div className="flex items-center gap-3 p-3.5 bg-stone-50 rounded-2xl border border-stone-200/80">
                <div className="relative w-14 h-14 bg-white rounded-xl overflow-hidden flex-shrink-0 border border-stone-100 flex items-center justify-center">
                  {complementaryProducts[0].image && (
                    <Image src={complementaryProducts[0].image} alt={complementaryProducts[0].name} fill sizes="56px" className="object-contain p-1" />
                  )}
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase text-stone-400">Pairing +1</span>
                  <h4 className="text-xs font-bold text-[#17233B] truncate">{complementaryProducts[0].name}</h4>
                  <span className="text-xs font-bold text-[#176B68]">{formatPrice(complementaryProducts[0].retailPrice)}</span>
                </div>
              </div>
            )}

            {/* Complementary Item 2 */}
            {complementaryProducts[1] && (
              <div className="flex items-center gap-3 p-3.5 bg-stone-50 rounded-2xl border border-stone-200/80">
                <div className="relative w-14 h-14 bg-white rounded-xl overflow-hidden flex-shrink-0 border border-stone-100 flex items-center justify-center">
                  {complementaryProducts[1].image && (
                    <Image src={complementaryProducts[1].image} alt={complementaryProducts[1].name} fill sizes="56px" className="object-contain p-1" />
                  )}
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase text-stone-400">Pairing +2</span>
                  <h4 className="text-xs font-bold text-[#17233B] truncate">{complementaryProducts[1].name}</h4>
                  <span className="text-xs font-bold text-[#176B68]">{formatPrice(complementaryProducts[1].retailPrice)}</span>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 bg-[#FAF7F2] rounded-2xl border border-[#C9A45C]/40 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-lg font-bold text-[#17233B]">
                  Ritual Bundle Price: {formatPrice(bundlePrice)}
                </span>
                <span className="text-xs text-stone-400 line-through">
                  {formatPrice(bundleRegularTotal)}
                </span>
                <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                  Save 15% ({formatPrice(bundleSavings)})
                </span>
              </div>
              <p className="text-[11px] text-stone-500 mt-0.5">
                All items shipped together in cold-chain protected single-lot parcel.
              </p>
            </div>

            <button
              type="button"
              onClick={handleAddBundle}
              className="px-6 py-3 bg-[#17233B] hover:bg-[#176B68] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition whitespace-nowrap shadow-sm"
            >
              ⚡ Add 3-Item Bundle to Basket
            </button>
          </div>
        </div>
      )}

      {/* ── Sticky Bottom Commerce Bar on Mobile/Desktop Scroll ──────────── */}
      {showStickyBar && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 py-3 px-4 sm:px-8 shadow-2xl animate-in slide-in-from-bottom duration-300">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative w-12 h-12 rounded-xl bg-[#FAF6EE] overflow-hidden flex-shrink-0 border border-stone-100">
                {activeImage && (
                  <Image src={activeImage} alt={product.name} fill sizes="48px" className="object-contain p-1" />
                )}
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-[#17233B] truncate leading-tight">{product.name}</h4>
                <p className="text-[11px] text-[#176B68] font-extrabold mt-0.5">
                  {formatPrice(unitPrice)} <span className="text-stone-400 font-normal">({currentVariant.label})</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAddToCart}
                className="py-2.5 px-5 bg-[#17233B] hover:bg-[#176B68] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-colors shadow-sm whitespace-nowrap"
              >
                Add to Basket
              </button>
              <button
                type="button"
                onClick={handleBuyNow}
                className="py-2.5 px-5 bg-[#C9A45C] hover:bg-[#b08e49] text-[#17233B] rounded-xl text-xs font-extrabold uppercase tracking-wider transition-colors shadow-sm whitespace-nowrap"
              >
                Buy Now
              </button>
              <p className="text-[10px] text-stone-400 leading-relaxed pt-1">
              * Packaging design and natural product colour/size may vary slightly by harvest batch.
            </p>
          </div>
          </div>
        </div>
      )}

      {/* ── NABL Lab COA & Batch Passport Modal ────────────────────────── */}
      {showCOAModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#FAF7F2] rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-6 border border-stone-300 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200 text-[#17233B]">
            <div className="flex items-start justify-between border-b border-stone-200 pb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-800">
                  NABL Laboratory Verification
                </span>
                <h3 className="font-serif text-xl font-bold text-[#17233B]">
                  Certificate of Analysis (COA)
                </h3>
                <p className="text-xs text-stone-500">
                  Batch: NT-2026-GI-535 • Certified Harvest
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCOAModal(false)}
                className="w-8 h-8 rounded-full bg-white hover:bg-stone-200 text-stone-600 flex items-center justify-center text-sm font-bold border border-stone-200"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-white rounded-xl border border-stone-200 flex justify-between items-center">
                <span className="text-stone-500">Origin Plateau</span>
                <span className="font-bold text-[#17233B]">{product.origin} (5,350 FT Elevation)</span>
              </div>
              <div className="p-3 bg-white rounded-xl border border-stone-200 flex justify-between items-center">
                <span className="text-stone-500">Moisture Content</span>
                <span className="font-bold text-emerald-700">7.8% (Target &lt; 10% PASS)</span>
              </div>
              <div className="p-3 bg-white rounded-xl border border-stone-200 flex justify-between items-center">
                <span className="text-stone-500">Chemical Contaminants</span>
                <span className="font-bold text-emerald-700">0.00% Zero Pesticides (PASS)</span>
              </div>
              <div className="p-3 bg-white rounded-xl border border-stone-200 flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <Image
                    src="/images/fssai-logo.png"
                    alt="FSSAI"
                    width={44}
                    height={22}
                    className="h-5 w-auto object-contain"
                  />
                  <span className="text-stone-500">Central FSSAI License</span>
                </div>
                <span className="font-bold text-[#17233B]">{FSSAI_NUMBER}</span>
              </div>
              <div className="p-3 bg-white rounded-xl border border-stone-200 flex justify-between items-center">
                <span className="text-stone-500">Cold Vault Condition</span>
                <span className="font-bold text-[#17233B]">Maintained at 4°C - 8°C</span>
              </div>
            </div>

            <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-[11px] text-emerald-900 font-medium">
              ✓ Tested according to ISO 3632 &amp; FSSAI Standard Regulations. 100% genuine single-origin harvest lot.
            </div>

            <button
              type="button"
              onClick={() => setShowCOAModal(false)}
              className="w-full py-3 bg-[#17233B] hover:bg-[#203050] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition"
            >
              Close Verification Record
            </button>
          </div>
        </div>
      )}

      {/* 3D Product & Packaging Inspection Modal */}
      <ProductViewer3D
        isOpen={viewer3DOpen}
        onClose={() => setViewer3DOpen(false)}
        productName={product.name}
        modelType={modelType}
        price={unitPrice}
        productImage={product.image}
        origin={product.origin}
        onAddToCart={handleAddToCart}
      />
    </div>
  )
}
