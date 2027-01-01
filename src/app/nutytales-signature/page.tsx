import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'NutyTales Signature Online India | NutyTales',
  description:
    'Shop NutyTales Signature Royale Boxes & Flagship Assortments online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/nutytales-signature',
  },
  openGraph: {
    title: 'NutyTales Signature | NutyTales',
    description: 'NutyTales Signature Royale Boxes & Flagship Assortments — delivered fresh across India.',
    url: 'https://nutytales.com/nutytales-signature',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function NutytalesSignaturePage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="nutytales-signature" />
    </Suspense>
  )
}
