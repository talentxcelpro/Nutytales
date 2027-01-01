import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Seeds & Mixes Online India | NutyTales',
  description:
    'Shop Chia, Pumpkin, Flax & Nutrient Seed Mixes online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/seeds',
  },
  openGraph: {
    title: 'Seeds & Mixes | NutyTales',
    description: 'Chia, Pumpkin, Flax & Nutrient Seed Mixes — delivered fresh across India.',
    url: 'https://nutytales.com/seeds',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function SeedsPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="seeds" />
    </Suspense>
  )
}
