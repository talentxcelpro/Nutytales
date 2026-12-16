import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PRODUCTS } from '@/lib/products-data'
import ShopProductCard from '@/components/shop/ShopProductCard'

export const revalidate = 3600

interface GiftCollectionConfig {
  slug: string
  title: string
  h1: string
  description: string
  maxPrice?: number
  minPrice?: number
  categoryFilter?: string[]
  faqs: { q: string; a: string }[]
}

const GIFT_COLLECTIONS: Record<string, GiftCollectionConfig> = {
  'under-1000': {
    slug: 'under-1000',
    title: 'Dry Fruits Gift Box Under ₹1,000 | Dry Fruits Gift Pack | NutyTales',
    h1: 'Dry Fruits Gift Box & Gift Packs Under ₹1,000',
    description:
      'Shop premium dry fruits gift boxes and reusable navy-and-gold tins under ₹1,000. Ideal for festive gifting, return gifts, and employee welcome kits across India.',
    maxPrice: 1000,
    faqs: [
      {
        q: 'Which is the best dry fruits gift box under ₹1,000?',
        a: 'Our NutyTales Signature Assortment (400g) at ₹749 comes in a reusable navy-and-gold tin with 100g each of Kaju, Almonds, Walnuts, and Pista.',
      },
      {
        q: 'Do you offer GST invoices for bulk dry fruits gift packs?',
        a: 'Yes, we provide GST invoices and custom branding options on bulk and corporate orders.',
      },
    ],
  },
  'under-2000': {
    slug: 'under-2000',
    title: 'Dry Fruits Gift Box Under ₹2,000 | Dry Fruits Hamper | NutyTales',
    h1: 'Luxury Dry Fruits Gift Box & Hampers Under ₹2,000',
    description:
      'Explore NutyTales Signature Royale Box (900g, ₹1,549), Signature Assortment (1kg, ₹1,699), and Signature Superfoods Box (1.25kg, ₹1,549) in reusable luxury tins.',
    minPrice: 700,
    maxPrice: 2000,
    faqs: [
      {
        q: 'What is inside the Signature Royale Box (₹1,549)?',
        a: 'It contains 900g across 9 compartments (100g each): Jumbo Khajoor, Anjeer, Munakka, Pumpkin Seeds, Mixed Seeds, Kaju, Almonds, Walnuts, and Pista.',
      },
      {
        q: 'Is shipping free on dry fruit boxes above ₹1,500?',
        a: 'Yes, all orders of ₹1,500 or more qualify for free Pan-India express shipping.',
      },
    ],
  },
  'employee-gifts': {
    slug: 'employee-gifts',
    title: 'Corporate Employee Dry Fruits Gift Box & Hampers | NutyTales',
    h1: 'Corporate Employee Dry Fruits Gift Boxes & Hampers',
    description:
      'Premium dry fruits gift boxes for employee onboarding, client appreciation, and festive corporate hampers with GST billing and Pan-India dispatch.',
    categoryFilter: ['nutytales-corporate', 'nutytales-signature'],
    faqs: [
      {
        q: 'Can we add our company logo to NutyTales Signature tins?',
        a: 'Yes, custom company sleeves and personalized greeting cards are available for bulk corporate orders.',
      },
      {
        q: 'Do you ship to multiple employee addresses?',
        a: 'Yes, we support both single-office bulk delivery and multi-address Pan-India dispatch.',
      },
    ],
  },
}

export function generateStaticParams() {
  return Object.keys(GIFT_COLLECTIONS).map((slug) => ({ slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const config = GIFT_COLLECTIONS[slug]
  if (!config) return { title: 'Gift Collections | NutyTales' }
  return {
    title: config.title,
    description: config.description,
    alternates: { canonical: `https://nutytales.com/gifts/${slug}` },
  }
}

export default async function GiftCollectionPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const config = GIFT_COLLECTIONS[slug]
  if (!config) notFound()

  const matchingProducts = PRODUCTS.filter((p) => {
    if (config.categoryFilter && !config.categoryFilter.includes(p.categorySlug)) {
      return false
    }
    if (config.maxPrice && p.retailPrice > config.maxPrice) return false
    if (config.minPrice && p.retailPrice < config.minPrice) return false
    return (
      p.categorySlug === 'nutytales-signature' ||
      p.categorySlug === 'nutytales-corporate' ||
      p.categorySlug === 'gift-packs' ||
      p.tags.includes('gift')
    )
  }).slice(0, 12)

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: config.faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  }

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#17233B] pt-28 pb-20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="space-y-3 border-b border-[#17233B]/10 pb-6">
          <div className="flex items-center gap-2 text-xs text-[#96732B] font-semibold uppercase tracking-wider">
            <Link href="/shop" className="hover:underline">Shop</Link>
            <span>/</span>
            <span>Dry Fruits Gift Boxes</span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#17233B]">
            {config.h1}
          </h1>
          <p className="text-sm sm:text-base text-[#17233B]/75 max-w-3xl">
            {config.description}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {matchingProducts.map((product) => (
            <ShopProductCard key={product.id} product={product} />
          ))}
        </div>

        <section className="rounded-2xl bg-white border border-[#e5dfd3] p-6 sm:p-8 space-y-4">
          <h2 className="font-serif text-2xl font-bold text-[#17233B]">
            Frequently Asked Questions
          </h2>
          <div className="space-y-4">
            {config.faqs.map((f) => (
              <div key={f.q} className="border-b border-[#efe9dd] pb-3 last:border-0">
                <h3 className="font-semibold text-[#17233B]">{f.q}</h3>
                <p className="mt-1 text-sm text-[#17233B]/75">{f.a}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  )
}
