import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Pine Nuts & Exotic Online India | NutyTales',
  description:
    'Shop Chilgoza Pine Nuts, Macadamia, Pecans & Hazelnuts online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/exotic-nuts',
  },
  openGraph: {
    title: 'Pine Nuts & Exotic | NutyTales',
    description: 'Chilgoza Pine Nuts, Macadamia, Pecans & Hazelnuts — delivered fresh across India.',
    url: 'https://nutytales.com/exotic-nuts',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function ExoticNutsPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="exotic-nuts" />
    </Suspense>
  )
}
