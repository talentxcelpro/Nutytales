import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Apricots & Valley Fruits Online India | NutyTales',
  description:
    'Shop Wild Kashmiri Apricots (Khubani) & Valley Fruits online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/apricots',
  },
  openGraph: {
    title: 'Apricots & Valley Fruits | NutyTales',
    description: 'Wild Kashmiri Apricots (Khubani) & Valley Fruits — delivered fresh across India.',
    url: 'https://nutytales.com/apricots',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function ApricotsPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="apricots" />
    </Suspense>
  )
}
