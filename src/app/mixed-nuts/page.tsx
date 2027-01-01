import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Mixed Nuts Online India | NutyTales',
  description:
    'Shop Signature Assorted Dry Fruits & Mixed Nuts online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/mixed-nuts',
  },
  openGraph: {
    title: 'Mixed Nuts | NutyTales',
    description: 'Signature Assorted Dry Fruits & Mixed Nuts — delivered fresh across India.',
    url: 'https://nutytales.com/mixed-nuts',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function MixedNutsPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="mixed-nuts" />
    </Suspense>
  )
}
