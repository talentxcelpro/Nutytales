import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Healthy Snacks Online India | NutyTales',
  description:
    'Shop Guilt-Free Roasted Dry Fruits & Healthy Snacks online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/healthy-snacks',
  },
  openGraph: {
    title: 'Healthy Snacks | NutyTales',
    description: 'Guilt-Free Roasted Dry Fruits & Healthy Snacks — delivered fresh across India.',
    url: 'https://nutytales.com/healthy-snacks',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function HealthySnacksPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="healthy-snacks" />
    </Suspense>
  )
}
