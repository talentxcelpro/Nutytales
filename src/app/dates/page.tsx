import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Premium Khajoor & Dates Online India — Medjool, Kalmi, Ajwa | NutyTales',
  description:
    'Shop India’s curated destination for premium dates (Khajoor). Royal Medjool Normal 1kg (₹1,499) & XL Jumbo 1kg (₹1,899), Madinah Kalmi, Ajwa, Safawi, Mabroom & Gift Boxes in 250g, 500g, and 1kg packs.',
  alternates: {
    canonical: 'https://nutytales.com/dates',
  },
  keywords: [
    'buy dates online india',
    'premium khajoor online',
    'royal medjool dates xl jumbo',
    'kalmi dates madinah price',
    'ajwa dates india',
    'dates gift box india',
  ],
  openGraph: {
    title: 'The Royal Khajoor Collection | NutyTales Dates',
    description:
      '16 curated date varieties from Jordan Valley, Madinah, Iran & Oman in 250g, 500g, and 1kg packs.',
    url: 'https://nutytales.com/dates',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function DatesPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="dates" />
    </Suspense>
  )
}
