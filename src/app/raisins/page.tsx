import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Raisins Online India | NutyTales',
  description:
    'Shop Golden, Green & Afghani Munakka Raisins (Kishmish) online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/raisins',
  },
  openGraph: {
    title: 'Raisins | NutyTales',
    description: 'Golden, Green & Afghani Munakka Raisins (Kishmish) — delivered fresh across India.',
    url: 'https://nutytales.com/raisins',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function RaisinsPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="raisins" />
    </Suspense>
  )
}
