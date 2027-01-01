import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Walnuts Online India | NutyTales',
  description:
    'Shop Kashmiri Kagzi Walnuts & Extra Light Halves (Akhrot) online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/walnuts',
  },
  openGraph: {
    title: 'Walnuts | NutyTales',
    description: 'Kashmiri Kagzi Walnuts & Extra Light Halves (Akhrot) — delivered fresh across India.',
    url: 'https://nutytales.com/walnuts',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function WalnutsPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="walnuts" />
    </Suspense>
  )
}
