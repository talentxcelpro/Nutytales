import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'NutyTales Corporate Online India | NutyTales',
  description:
    'Shop Corporate Gifting Dry Fruit Boxes & Bulk Packs online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/nutytales-corporate',
  },
  openGraph: {
    title: 'NutyTales Corporate | NutyTales',
    description: 'Corporate Gifting Dry Fruit Boxes & Bulk Packs — delivered fresh across India.',
    url: 'https://nutytales.com/nutytales-corporate',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function NutytalesCorporatePage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="nutytales-corporate" />
    </Suspense>
  )
}
