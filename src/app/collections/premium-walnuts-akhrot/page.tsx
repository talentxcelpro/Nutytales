import type { Metadata } from 'next'
import { PRODUCTS } from '@/lib/products-data'
import WalnutsCollectionClient from '@/components/collections/WalnutsCollectionClient'

export const metadata: Metadata = {
  title: 'Premium Walnuts & Akhrot – NutyTales | Buy Kashmiri Akhrot & Giri Online',
  description:
    'Discover hand-selected walnuts from Kashmir, California, and Chile. Shop Whole Walnuts (Akhrot Sabut) and Premium Walnut Kernels (Akhrot Giri) in 500g and 1kg packs.',
  keywords: [
    'Buy Kashmiri Akhrot Online',
    'Premium Kashmir Walnuts',
    'Kashmir Kagzi Walnuts',
    'Walnut Giri Online',
    'Chilean Walnut Kernels',
    'California Walnut Halves',
    'Extra Light Walnut Kernels',
    'Premium Akhrot Online India',
  ],
  openGraph: {
    title: 'Premium Walnuts & Akhrot – NutyTales',
    description:
      'Discover hand-selected walnuts from Kashmir and leading international growing regions.',
    url: 'https://nutytales.com/collections/premium-walnuts-akhrot',
    type: 'website',
  },
}

const WHOLE_IDS = new Set(['wln-col-01', 'wln-col-02', 'wln-col-03', 'wln-col-04', 'wln-col-05'])
const KERNEL_IDS = new Set(['wln-col-06', 'wln-col-07', 'wln-col-08', 'wln-col-09', 'wln-col-10', 'wln-col-11'])

export default function PremiumWalnutsAkhrotPage() {
  const wholeWalnuts = PRODUCTS.filter((p) => WHOLE_IDS.has(p.id))
  const kernelWalnuts = PRODUCTS.filter((p) => KERNEL_IDS.has(p.id))

  return (
    <main className="min-h-screen bg-[#FAF5ED] pt-20 sm:pt-24 pb-16 text-[#17233B]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <header className="border-b border-[#EAE3D5] pb-4">
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#B8934A]">
            NutyTales Curated Collection
          </span>
          <h1 className="font-serif text-2xl sm:text-4xl font-bold text-[#17233B] mt-1">
            Premium Walnuts &amp; Akhrot
          </h1>
          <p className="text-xs sm:text-sm text-[#7A6D5E] mt-1.5 max-w-2xl">
            Discover hand-selected walnuts from Kashmir and leading international growing regions.
          </p>
        </header>

        <WalnutsCollectionClient wholeWalnuts={wholeWalnuts} kernelWalnuts={kernelWalnuts} />
      </div>
    </main>
  )
}
