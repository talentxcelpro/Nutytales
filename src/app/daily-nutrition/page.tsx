import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Daily Nutrition Online India | NutyTales',
  description:
    'Shop Daily Nutrition Packs for Families & Active Lifestyles online from NutyTales. Direct-origin quality in 250g, 500g, and 1kg packs with pan-India delivery.',
  alternates: {
    canonical: 'https://nutytales.com/daily-nutrition',
  },
  openGraph: {
    title: 'Daily Nutrition | NutyTales',
    description: 'Daily Nutrition Packs for Families & Active Lifestyles — delivered fresh across India.',
    url: 'https://nutytales.com/daily-nutrition',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function DailyNutritionPage() {
  return (
    <Suspense>
      <ShopCatalogClient initialCategory="daily-nutrition" />
    </Suspense>
  )
}
