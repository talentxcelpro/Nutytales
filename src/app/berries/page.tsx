import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Berries & Superfoods Online India | NutyTales',
  description:
    'Shop Dried Cranberries, Blueberries & Superfood Berries online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/berries',
  },
  openGraph: {
    title: 'Berries & Superfoods | NutyTales',
    description: 'Dried Cranberries, Blueberries & Superfood Berries — delivered fresh across India.',
    url: 'https://nutytales.com/berries',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function BerriesPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="berries" />
    </Suspense>
  )
}
