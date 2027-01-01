import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Pure Valley Honey Online India | NutyTales',
  description:
    'Shop Raw Unprocessed Kashmiri Acacia & Sidr Honey online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/honey',
  },
  openGraph: {
    title: 'Pure Valley Honey | NutyTales',
    description: 'Raw Unprocessed Kashmiri Acacia & Sidr Honey — delivered fresh across India.',
    url: 'https://nutytales.com/honey',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function HoneyPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="honey" />
    </Suspense>
  )
}
