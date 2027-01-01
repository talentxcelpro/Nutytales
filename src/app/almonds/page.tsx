import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Almonds Online India | NutyTales',
  description:
    'Shop Premium California & Kashmiri Mamra Almonds (Badam) online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/almonds',
  },
  openGraph: {
    title: 'Almonds | NutyTales',
    description: 'Premium California & Kashmiri Mamra Almonds (Badam) — delivered fresh across India.',
    url: 'https://nutytales.com/almonds',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function AlmondsPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="almonds" />
    </Suspense>
  )
}
