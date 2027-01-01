import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Pistachios Online India | NutyTales',
  description:
    'Shop Iranian Roasted & Salted Pistachios (Pista) online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/pistachios',
  },
  openGraph: {
    title: 'Pistachios | NutyTales',
    description: 'Iranian Roasted & Salted Pistachios (Pista) — delivered fresh across India.',
    url: 'https://nutytales.com/pistachios',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function PistachiosPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="pistachios" />
    </Suspense>
  )
}
