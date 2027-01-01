import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Kashmir Saffron Online India | NutyTales',
  description:
    'Shop Pure Pampore Mongra Kashmir Saffron (Kesar) online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/saffron',
  },
  openGraph: {
    title: 'Kashmir Saffron | NutyTales',
    description: 'Pure Pampore Mongra Kashmir Saffron (Kesar) — delivered fresh across India.',
    url: 'https://nutytales.com/saffron',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function SaffronPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="saffron" />
    </Suspense>
  )
}
