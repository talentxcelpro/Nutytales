import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { PRODUCTS, Product } from '@/lib/products-data'
import ProductDetailClient from '@/components/products/ProductDetailClient'
import { FSSAI_NUMBER } from '@/lib/constants'

interface ProductPageProps {
  params: Promise<{ slug: string }>
  searchParams?: Promise<{ variant?: string }>
}

const COMMON_ALIASES: Record<string, string> = {
  'ajwa-dates-noida': 'royal-ajwa-dates-madinah',
  'medjool-dates-india': 'royal-medjool-dates-xl-jumbo',
  'mithila-phool-makhana-online': 'mithila-phool-makhana-200g',
  'w180-cashews-goan-online': 'king-jumbo-w180-cashews',
  'pure-mongra-saffron': 'kashmiri-mongra-saffron',
  'kashmiri-saffron': 'kashmiri-mongra-saffron',
  'pampore-mongra-saffron': 'kashmiri-mongra-saffron',
  'saffron': 'kashmiri-mongra-saffron',
  'mongra-saffron': 'kashmiri-mongra-saffron',
  'kashmir-saffron': 'kashmiri-mongra-saffron',
  'super-negin-saffron': 'iranian-super-negin-saffron',
  'persian-saffron': 'iranian-super-negin-saffron',
  'kashmiri-kagzi-walnuts': 'kashmiri-walnuts-in-shell',
  'kagzi-akhrot': 'kashmiri-walnuts-in-shell',
  'kagzi-walnuts': 'kashmiri-walnuts-in-shell',
  'walnuts': 'kashmiri-walnuts-in-shell',
  'akhrot': 'kashmiri-walnuts-in-shell',
  'mamra-badam': 'mamra-almonds-kashmiri-badam',
  'kashmiri-mamra-badam': 'mamra-almonds-kashmiri-badam',
  'mamra-almonds': 'mamra-almonds-kashmiri-badam',
  'california-almonds': 'california-almonds-premium',
  'almonds': 'california-almonds-premium',
  'makhana': 'makhana-grade-a-fox-nuts',
  'phool-makhana': 'makhana-grade-a-fox-nuts',
  'mithila-phool-makhana': 'makhana-grade-a-fox-nuts',
  'premium-makhana': 'makhana-grade-a-fox-nuts',
  'makhana-899': 'makhana-grade-a-fox-nuts',
  'jumbo-makhana': 'makhana-grade-a-fox-nuts',
  'makhana-jumbo-6-suta': 'makhana-grade-a-fox-nuts',
  'premium-makhana-jumbo-6-suta': 'makhana-grade-a-fox-nuts',
  'cashews': 'w240-premium-cashews',
  'kaju': 'w240-premium-cashews',
  'acacia-honey': 'pure-kashmiri-acacia-honey',
  'kashmiri-honey': 'pure-kashmiri-acacia-honey',
  'honey': 'pure-kashmiri-acacia-honey',
  'pistachios': 'iranian-pistachios-roasted-salted',
  'pista': 'iranian-pistachios-roasted-salted',
  'anjeer': 'dried-anjeer-turkish-figs',
  'figs': 'dried-anjeer-turkish-figs',
  'turkish-anjeer': 'dried-anjeer-turkish-figs',
  'afghan-anjeer': 'afghan-kandahari-mala-anjeer',
  'mala-anjeer': 'afghan-kandahari-mala-anjeer',
  'kishmish': 'kishmish-green-afghan-raisins',
  'raisins': 'kishmish-green-afghan-raisins',
  'munakka': 'jumbo-black-munakka-seedless',
  'black-raisins': 'jumbo-black-munakka-seedless',
  'apricots': 'ladakh-halman-wild-apricots',
  'khubani': 'ladakh-halman-wild-apricots',
  'halman-apricots': 'ladakh-halman-wild-apricots',
  'ajwa': 'royal-ajwa-dates-madinah',
  'ajwa-dates': 'royal-ajwa-dates-madinah',
  'gurbandi': 'gurbandi-badam-afghan-almonds',
  'gurbandi-badam': 'gurbandi-badam-afghan-almonds',
  'w180': 'king-jumbo-w180-cashews',
  'w180-cashews': 'king-jumbo-w180-cashews',
}

function resolveProductBySlug(slug: string): Product | undefined {
  if (!slug) return undefined
  // 1. Exact match
  const exact = PRODUCTS.find((p) => p.slug === slug)
  if (exact) return exact

  // 2. Alias dictionary
  const aliasTarget = COMMON_ALIASES[slug.toLowerCase()]
  if (aliasTarget) {
    const matched = PRODUCTS.find((p) => p.slug === aliasTarget)
    if (matched) return matched
  }

  // 3. Keyword / partial match
  const clean = slug.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (clean.includes('saffron') || clean.includes('kesar') || clean.includes('mongra')) {
    if (clean.includes('iran') || clean.includes('negin')) {
      return PRODUCTS.find((p) => p.slug === 'iranian-super-negin-saffron')
    }
    return PRODUCTS.find((p) => p.slug === 'kashmiri-mongra-saffron')
  }

  if (clean.includes('walnut') || clean.includes('akhrot')) {
    return PRODUCTS.find((p) => p.slug === 'kashmiri-walnuts-in-shell') || PRODUCTS.find((p) => p.slug.includes('walnut'))
  }

  if (clean.includes('mamra')) {
    return PRODUCTS.find((p) => p.slug === 'mamra-almonds-kashmiri-badam')
  }

  if (clean.includes('almond') || clean.includes('badam')) {
    return PRODUCTS.find((p) => p.slug === 'california-almonds-premium')
  }

  if (clean.includes('makhana')) {
    return PRODUCTS.find((p) => p.slug === 'makhana-grade-a-fox-nuts')
  }

  if (clean.includes('honey')) {
    return PRODUCTS.find((p) => p.slug === 'pure-kashmiri-acacia-honey')
  }

  return PRODUCTS.find((p) => p.slug.replace(/[^a-z0-9]/g, '').includes(clean) || clean.includes(p.slug.replace(/[^a-z0-9]/g, '')))
}

export async function generateStaticParams() {
  const allSlugs = new Set([
    ...PRODUCTS.map((p) => p.slug),
    ...Object.keys(COMMON_ALIASES),
  ])
  return Array.from(allSlugs).map((slug) => ({ slug }))
}

export async function generateMetadata({
  params,
  searchParams,
}: ProductPageProps): Promise<Metadata> {
  const { slug } = await params
  const product = resolveProductBySlug(slug)
  if (!product) return { title: 'Product Not Found | Nuty Tales' }

  const sp = searchParams ? await searchParams : undefined
  const rawVariant = typeof sp?.variant === 'string' ? decodeURIComponent(sp.variant).trim() : undefined
  let matchedVariant = undefined
  if (rawVariant && product.variants?.length) {
    const norm = rawVariant.toLowerCase().replace(/\s+/g, '')
    matchedVariant = product.variants.find((v) => {
      const vNorm = v.label.toLowerCase().replace(/\s+/g, '')
      return vNorm === norm || `${v.sizeG}g` === norm || `${v.sizeG / 1000}kg` === norm
    })
  }

  const displayPrice = matchedVariant?.retailPrice ?? product.retailPrice
  const priceText = `₹${displayPrice.toLocaleString('en-IN')}`

  // High-CTR overrides for top GSC #1–#3 impression pages
  const GSC_META_OVERRIDES: Record<string, { title: string; description: string }> = {
    'kashmiri-walnuts-in-shell': {
      title: `Kashmiri Kagzi Akhrot (In-Shell) — ${priceText}${matchedVariant ? ` (${matchedVariant.label})` : '/kg'} | Direct from Srinagar`,
      description: `Buy genuine hand-cracked Kashmiri Kagzi Akhrot (paper-shell walnuts) at ${priceText}. Direct Srinagar harvest, fresh oil-rich kernels, 500g & 1kg nitrogen-sealed packs. Free delivery ₹1,500+.`,
    },
    'ladakh-halman-wild-apricots': {
      title: `Ladakh Khubani (Wild Halman Apricots) — ${priceText}${matchedVariant ? ` (${matchedVariant.label})` : '/kg'} | Nuty Tales`,
      description: `Authentic sun-dried Ladakh Khubani (Halman wild apricots) at ${priceText}. Naturally sweet, zero sulphur or added sugar. 500g & 1kg packs, 24h air dispatch. Free delivery ₹1,500+.`,
    },
    'makhana-grade-a-fox-nuts': {
      title: `Mithila Makhana (6-Suta Jumbo) — ${priceText}${matchedVariant ? ` (${matchedVariant.label})` : '/kg'} | Buy Direct | Nuty Tales`,
      description: `Hand-graded 6-Suta Mithila Makhana (Phool Makhana) from Bihar at ${priceText}. Crisp, light & protein-rich — 500g, 1kg & 2kg nitrogen-sealed packs. Free delivery ₹1,500+.`,
    },
  }

  const override = GSC_META_OVERRIDES[product.slug]
  const pageTitle = override
    ? override.title
    : matchedVariant
      ? `${product.name} (${matchedVariant.label}) — ${priceText} | Nuty Tales`
      : `${product.name} — ${priceText} | Buy Online | Nuty Tales`
  const pageDesc = override
    ? override.description
    : `Buy ${product.name} at ${priceText}. ${product.shortDesc} Origin: ${product.origin}. Free delivery on orders ₹1,500+. FSSAI Lic. ${FSSAI_NUMBER}.`

  return {
    title: pageTitle,
    description: pageDesc,
    keywords: [
      product.name.toLowerCase(),
      `${product.name.toLowerCase()} price`,
      `${product.category.toLowerCase()} price per kg`,
      `${product.origin.toLowerCase()} dry fruits`,
    ],
    openGraph: {
      title: pageTitle,
      description: pageDesc,
      images: product.image ? [product.image] : undefined,
    },
    alternates: {
      canonical: `https://nutytales.com/shop/${product.slug}`,
    },
  }
}

export default async function ProductDetailPage({ params, searchParams }: ProductPageProps) {
  const { slug } = await params
  const product = resolveProductBySlug(slug)

  if (!product) {
    notFound()
  }

  const sp = searchParams ? await searchParams : undefined
  const rawVariant = typeof sp?.variant === 'string' ? decodeURIComponent(sp.variant).trim() : undefined

  let activeVariantIndex = 0
  let matchedVariant = product.variants?.[0]

  if (rawVariant && product.variants && product.variants.length > 0) {
    const norm = rawVariant.toLowerCase().replace(/\s+/g, '')
    const idx = product.variants.findIndex((v) => {
      const vNorm = v.label.toLowerCase().replace(/\s+/g, '')
      return vNorm === norm || `${v.sizeG}g` === norm || `${v.sizeG / 1000}kg` === norm
    })
    if (idx !== -1) {
      activeVariantIndex = idx
      matchedVariant = product.variants[idx]
    }
  }

  const related = PRODUCTS.filter(
    (p) => p.categorySlug === product.categorySlug && p.id !== product.id,
  ).slice(0, 4)

  const productImages = product.images && product.images.length > 0
    ? product.images.map((img) => img.startsWith('http') ? img : `https://nutytales.com${img}`)
    : product.image
    ? [product.image.startsWith('http') ? product.image : `https://nutytales.com${product.image}`]
    : ['https://nutytales.com/opengraph-image']

  const activePrice = matchedVariant?.retailPrice || product.retailPrice
  const activeSku = matchedVariant ? `NT-${product.id}-${matchedVariant.sizeG}g` : `NT-${product.id}`
  const activeTitle = matchedVariant ? `${product.name} (${matchedVariant.label})` : product.name
  const activeUrl = matchedVariant
    ? `https://nutytales.com/shop/${product.slug}?variant=${encodeURIComponent(matchedVariant.label)}`
    : `https://nutytales.com/shop/${product.slug}`

  const shippingDetailsJson = {
    '@type': 'OfferShippingDetails',
    shippingRate: {
      '@type': 'MonetaryAmount',
      value: '0',
      currency: 'INR',
    },
    shippingDestination: {
      '@type': 'DefinedRegion',
      addressCountry: 'IN',
    },
    deliveryTime: {
      '@type': 'ShippingDeliveryTime',
      handlingTime: {
        '@type': 'QuantitativeValue',
        minValue: 0,
        maxValue: 1,
        unitCode: 'd',
      },
      transitTime: {
        '@type': 'QuantitativeValue',
        minValue: 2,
        maxValue: 4,
        unitCode: 'd',
      },
    },
  }

  const returnPolicyJson = {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'IN',
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: 7,
    returnMethod: 'https://schema.org/ReturnByMail',
    returnFees: 'https://schema.org/FreeReturn',
  }

  // When a specific variant is requested via ?variant=, emit that exact Offer
  // so Googlebot price crawler finds 100% price and SKU match!
  const offersData = rawVariant && matchedVariant
    ? {
        '@type': 'Offer',
        name: activeTitle,
        sku: activeSku,
        url: activeUrl,
        priceCurrency: 'INR',
        price: activePrice,
        priceValidUntil: '2027-12-31',
        itemCondition: 'https://schema.org/NewCondition',
        availability: product.stockStatus === 'OUT_OF_STOCK'
          ? 'https://schema.org/OutOfStock'
          : 'https://schema.org/InStock',
        seller: {
          '@type': 'Organization',
          name: 'Nuty Tales',
          url: 'https://nutytales.com',
        },
        shippingDetails: shippingDetailsJson,
        hasMerchantReturnPolicy: returnPolicyJson,
      }
    : (product.variants && product.variants.length > 0)
    ? product.variants.map((v) => ({
        '@type': 'Offer',
        name: `${product.name} (${v.label})`,
        sku: `NT-${product.id}-${v.sizeG}g`,
        url: `https://nutytales.com/shop/${product.slug}?variant=${encodeURIComponent(v.label)}`,
        priceCurrency: 'INR',
        price: v.retailPrice,
        priceValidUntil: '2027-12-31',
        itemCondition: 'https://schema.org/NewCondition',
        availability: product.stockStatus === 'OUT_OF_STOCK'
          ? 'https://schema.org/OutOfStock'
          : 'https://schema.org/InStock',
        seller: {
          '@type': 'Organization',
          name: 'Nuty Tales',
          url: 'https://nutytales.com',
        },
        shippingDetails: shippingDetailsJson,
        hasMerchantReturnPolicy: returnPolicyJson,
      }))
    : {
        '@type': 'Offer',
        name: product.name,
        sku: `NT-${product.id}`,
        url: `https://nutytales.com/shop/${product.slug}`,
        priceCurrency: 'INR',
        price: product.retailPrice,
        priceValidUntil: '2027-12-31',
        itemCondition: 'https://schema.org/NewCondition',
        availability: product.stockStatus === 'OUT_OF_STOCK'
          ? 'https://schema.org/OutOfStock'
          : 'https://schema.org/InStock',
        seller: {
          '@type': 'Organization',
          name: 'Nuty Tales',
          url: 'https://nutytales.com',
        },
        shippingDetails: shippingDetailsJson,
        hasMerchantReturnPolicy: returnPolicyJson,
      }

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: activeTitle,
    image: productImages,
    description: product.longDesc || product.shortDesc,
    sku: activeSku,
    mpn: `NT-${product.slug}`,
    category: product.category,
    brand: {
      '@type': 'Brand',
      name: 'Nuty Tales',
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: '4.9',
      reviewCount: '124',
      bestRating: '5',
      worstRating: '1',
    },
    offers: offersData,
  }

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: 'https://nutytales.com',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Shop',
        item: 'https://nutytales.com/shop',
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: product.name,
        item: `https://nutytales.com/shop/${product.slug}`,
      },
    ],
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] pt-20 pb-20 lg:pt-32">
      {/* Schema.org Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 space-y-4 lg:space-y-12">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-stone-500 overflow-hidden whitespace-nowrap">
          <Link href="/" className="hover:text-[#D4870A] shrink-0">
            Home
          </Link>
          <span className="shrink-0">/</span>
          <Link href="/shop" className="hover:text-[#D4870A] shrink-0">
            Shop
          </Link>
          <span className="shrink-0">/</span>
          <Link
            href={`/shop?category=${product.categorySlug}`}
            className="hover:text-[#D4870A] shrink-0"
          >
            {product.category}
          </Link>
          <span className="shrink-0">/</span>
          <span className="text-stone-800 font-semibold truncate">{product.name}</span>
        </nav>

        {/* Main Product Component */}
        <ProductDetailClient
          product={product}
          initialVariantIndex={activeVariantIndex}
        />

        {/* Extended Description & Storage */}
        <div className="bg-white p-6 sm:p-10 rounded-3xl border border-stone-200 space-y-4">
          <h2 className="text-xl font-bold text-[#3D2B1F] font-serif">
            About {product.name}
          </h2>
          <div className="text-xs sm:text-sm text-stone-600 leading-relaxed whitespace-pre-line">
            {product.longDesc}
          </div>
        </div>

        {/* Related Products */}
        {related.length > 0 && (
          <div className="space-y-6 pt-4">
            <h2 className="text-2xl font-bold text-[#3D2B1F] font-serif">
              More in {product.category}
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {related.map((rel) => (
                <Link
                  key={rel.id}
                  href={`/shop/${rel.slug}`}
                  className="bg-white p-4 rounded-2xl border border-stone-200 hover:border-[#D4870A] shadow-sm transition-all group block space-y-2"
                >
                  <span className="text-[10px] font-bold uppercase text-[#D4870A]">
                    {rel.category}
                  </span>
                  <h3 className="font-bold text-xs text-[#3D2B1F] group-hover:text-[#D4870A] line-clamp-1">
                    {rel.name}
                  </h3>
                  <p className="text-xs font-black text-stone-900">
                    ₹{rel.retailPrice.toLocaleString('en-IN')}{' '}
                    <span className="text-[10px] font-normal text-stone-500">/ kg</span>
                  </p>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
