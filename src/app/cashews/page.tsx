import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Cashews Online India | NutyTales',
  description:
    'Shop Whole White W180, W240 & Roasted Cashews (Kaju) online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/cashews',
  },
  openGraph: {
    title: 'Cashews | NutyTales',
    description: 'Whole White W180, W240 & Roasted Cashews (Kaju) — delivered fresh across India.',
    url: 'https://nutytales.com/cashews',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function CashewsPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="cashews" />
    </Suspense>
  )
}
