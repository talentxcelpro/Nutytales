import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { PRODUCTS } from '@/lib/products-data'

export const metadata: Metadata = {
  title: 'Wholesale Dry Fruits & Makhana (5 kg – 100 kg+) | Nuty Tales',
  description:
    'Origin-direct wholesale sacks (5 kg to 100 kg+) of Kashmiri Kagzi walnuts, Mamra almonds, Pampore saffron, and Mithila jumbo makhana. White-labelling & private-label packaging available on all orders.',
  keywords: [
    'wholesale dry fruits India',
    'Khari Baoli dry fruits wholesale',
    'bulk makhana supplier',
    'white label dry fruits India',
    'Kashmiri walnuts wholesale',
    'Mamra almonds bulk',
    'Nuty Tales wholesale',
  ],
  alternates: {
    canonical: 'https://nutytales.com/wholesale',
  },
  openGraph: {
    title: 'Wholesale Dry Fruits & Makhana (5 kg – 100 kg+) | Nuty Tales',
    description:
      'Origin-direct wholesale pricing for distributors, retailers, hotels, and corporate buyers. White-labelling available on all orders.',
    url: 'https://nutytales.com/wholesale',
    type: 'website',
  },
}

export default function WholesaleCatalogPage() {
  return (
    <main className="min-h-screen bg-[#FDFBF7] pt-24 pb-16 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 pb-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#704B32]">
              Wholesaler Segment · Bulk Sacks (5 kg – 100 kg+)
            </span>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-[#17233B] mt-1">
              Wholesale Product Catalog
            </h1>
            <p className="text-sm text-stone-600 mt-2 max-w-2xl">
              Direct-from-origin bulk pricing for distributors, retailers, hotels, and corporate buyers.
            </p>
            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
              <span>✓</span>
              <span>White-labelling &amp; custom private-label packaging available on all wholesale orders</span>
            </div>
          </div>
          <Link
            href="/b2b"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#17233B] text-white text-xs font-bold uppercase tracking-wider hover:bg-[#203050] transition-colors shrink-0"
          >
            B2B Procurement Terminal →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {PRODUCTS.map((product) => (
            <Link
              key={product.id}
              href={`/shop/${product.slug}?mode=wholesale`}
              className="group bg-white rounded-2xl border border-stone-200/80 p-5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="relative aspect-[4/3] rounded-xl bg-[#FAF8F5] overflow-hidden mb-4 flex items-center justify-center">
                  {product.image ? (
                    <Image
                      src={product.image}
                      alt={product.name}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="object-contain p-4 group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <span className="text-4xl">🥜</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#704B32] uppercase tracking-wider">
                  <span>{product.category}</span>
                  <span>{product.grade}</span>
                </div>

                <h2 className="font-serif text-lg font-bold text-[#17233B] mt-1 group-hover:text-[#704B32] transition-colors line-clamp-2">
                  {product.name}
                </h2>
                <p className="text-xs text-stone-500 mt-1 line-clamp-2">{product.origin}</p>
              </div>

              <div className="mt-4 pt-4 border-t border-stone-100 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-stone-400 block">
                    Wholesale from
                  </span>
                  <span className="text-lg font-extrabold text-[#17233B]">
                    ₹{product.b2bPricePerKg.toLocaleString('en-IN')} / kg
                  </span>
                  <span className="text-[11px] font-semibold text-stone-500 block">
                    + 5% GST
                  </span>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-[#17233B]/5 text-[#17233B] text-xs font-bold group-hover:bg-[#17233B] group-hover:text-white transition-colors">
                  5 kg – 100 kg+ →
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  )
}
