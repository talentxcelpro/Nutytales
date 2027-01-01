import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Makhana Online India | NutyTales',
  description:
    'Shop GI-Tagged Mithila Jumbo 6 Suta Makhana (Fox Nuts) online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/makhana',
  },
  openGraph: {
    title: 'Makhana | NutyTales',
    description: 'GI-Tagged Mithila Jumbo 6 Suta Makhana (Fox Nuts) — delivered fresh across India.',
    url: 'https://nutytales.com/makhana',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function MakhanaPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="makhana" />
    </Suspense>
  )
}
