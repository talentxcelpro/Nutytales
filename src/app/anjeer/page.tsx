import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Anjeer & Figs Online India | NutyTales',
  description:
    'Shop Wild Afghan Anjeer & Dried Figs online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/anjeer',
  },
  openGraph: {
    title: 'Anjeer & Figs | NutyTales',
    description: 'Wild Afghan Anjeer & Dried Figs — delivered fresh across India.',
    url: 'https://nutytales.com/anjeer',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function AnjeerPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="anjeer" />
    </Suspense>
  )
}
