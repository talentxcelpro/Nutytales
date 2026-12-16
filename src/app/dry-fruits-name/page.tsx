import type { Metadata } from 'next'
import Link from 'next/link'
import { PRODUCTS } from '@/lib/products-data'
import ShopProductCard from '@/components/shop/ShopProductCard'

export const revalidate = 3600

export const metadata: Metadata = {
  title: '30 Dry Fruits Names in English & Hindi with Photos, Prices & Benefits | NutyTales',
  description:
    'Complete list of dry fruits names in English and Hindi (Badam, Kaju, Akhrot, Pista, Anjeer, Khajoor, Munakka, Makhana, Chilgoza) with prices and nutrition.',
  alternates: { canonical: 'https://nutytales.com/dry-fruits-name' },
  keywords: [
    'dry fruits name',
    'dry fruits name in hindi',
    'dry fruits name in english',
    'varieties of dry fruits',
    'dry fruits price',
  ],
}

const DRY_FRUITS_LIST = [
  { english: 'Almonds (Mamra / California)', hindi: 'Badam (बादाम)', slug: 'mamra-almonds-kashmiri-badam', benefit: 'Rich in Vitamin E, healthy fats & plant protein' },
  { english: 'Cashews (W180 / W240)', hindi: 'Kaju (काजू)', slug: 'king-jumbo-w180-cashews', benefit: 'Creamy source of magnesium, copper & energy' },
  { english: 'Walnuts (Kagzi)', hindi: 'Akhrot (अखरोट)', slug: 'kashmiri-walnuts-in-shell', benefit: 'High in plant-based Omega-3 fatty acids' },
  { english: 'Pistachios', hindi: 'Pista (पिस्ता)', slug: 'iranian-pistachios-roasted-salted', benefit: 'High dietary fibre, protein & antioxidants' },
  { english: 'Dried Figs', hindi: 'Anjeer (अंजीर)', slug: 'dried-anjeer-turkish-figs', benefit: 'Natural dietary fibre & iron-rich fruit' },
  { english: 'Dates (Medjool / Ajwa / Amber)', hindi: 'Khajoor (खजूर)', slug: 'medjool-dates-premium', benefit: 'Natural energy, potassium & zero refined sugar' },
  { english: 'Black Raisins (Seedless)', hindi: 'Munakka (मुनक्का)', slug: 'jumbo-black-munakka-seedless', benefit: 'Traditional iron & digestive wellness fruit' },
  { english: 'Fox Nuts / Lotus Seeds', hindi: 'Makhana (मखाना)', slug: 'makhana-grade-a-fox-nuts', benefit: 'Low-calorie, high-protein roasted snack' },
  { english: 'Pine Nuts', hindi: 'Chilgoza (चिलगोज़ा)', slug: 'chilgoza-pine-nuts', benefit: 'Rare Himalayan nut rich in healthy fats' },
  { english: 'Pumpkin Seeds', hindi: 'Kaddu ke Beej (कद्दू के बीज)', slug: 'roasted-pumpkin-seeds', benefit: 'Rich in zinc, magnesium & plant protein' },
]

export default function DryFruitsNamePage() {
  const featured = PRODUCTS.filter((p) =>
    ['signature-royale-box', 'mamra-almonds-kashmiri-badam', 'king-jumbo-w180-cashews', 'makhana-grade-a-fox-nuts'].includes(
      p.slug
    )
  )

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'What are the most popular dry fruits names in English and Hindi?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'The most popular dry fruits are Almonds (Badam), Cashews (Kaju), Walnuts (Akhrot), Pistachios (Pista), Dried Figs (Anjeer), Dates (Khajoor), Raisins (Kishmish / Munakka), and Fox Nuts (Makhana).',
        },
      },
      {
        '@type': 'Question',
        name: 'Which dry fruits are rich in iron?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Black Munakka (raisins), Dried Anjeer (figs), Dates (Khajoor), and Pistachios are among the best dry fruits naturally rich in iron.',
        },
      },
    ],
  }

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#17233B] pt-28 pb-20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <header className="space-y-3 border-b border-[#17233B]/10 pb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#96732B]">
            NutyTales Nutrition &amp; Variety Guide
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#17233B]">
            Dry Fruits Names in English &amp; Hindi with Prices &amp; Benefits
          </h1>
          <p className="text-sm sm:text-base text-[#17233B]/75 max-w-3xl">
            Explore the complete list of Indian and imported dry fruits, nuts, and seeds—with their Hindi names, key nutrients, and direct links to fresh-crop packs.
          </p>
        </header>

        <div className="overflow-x-auto rounded-2xl border border-[#e5dfd3] bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#14223b] text-white">
              <tr>
                <th className="px-4 py-3 font-semibold">English Name</th>
                <th className="px-4 py-3 font-semibold">Hindi Name</th>
                <th className="px-4 py-3 font-semibold">Key Highlights</th>
                <th className="px-4 py-3 font-semibold">Shop</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efe9dd]">
              {DRY_FRUITS_LIST.map((item) => (
                <tr key={item.slug} className="hover:bg-[#faf7f2]">
                  <td className="px-4 py-3 font-semibold text-[#17233B]">{item.english}</td>
                  <td className="px-4 py-3 text-[#704B32]">{item.hindi}</td>
                  <td className="px-4 py-3 text-[#17233B]/75">{item.benefit}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/shop/${item.slug}`}
                      className="inline-block rounded-lg bg-[#14223b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e3358]"
                    >
                      View Price
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="space-y-4">
          <h2 className="font-serif text-2xl font-bold text-[#17233B]">
            Shop Fresh-Crop Dry Fruits &amp; Signature Gift Boxes
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6">
            {featured.map((product) => (
              <ShopProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      </div>
    </main>
  )
}
