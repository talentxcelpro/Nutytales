import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Gift Packs Online India | NutyTales',
  description:
    'Shop Luxury Dry Fruit Gift Boxes & Festive Packs online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/gift-packs',
  },
  openGraph: {
    title: 'Gift Packs | NutyTales',
    description: 'Luxury Dry Fruit Gift Boxes & Festive Packs — delivered fresh across India.',
    url: 'https://nutytales.com/gift-packs',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function GiftPacksPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="gift-packs" />
    </Suspense>
  )
}
