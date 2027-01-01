import type { Metadata } from 'next'
import { Suspense } from 'react'
import ShopCatalogClient from '@/components/shop/ShopCatalogClient'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Dry Fruits Online | Dry Fruits Gift Box, Mamra Badam & Wholesale | Nuty Tales',
  description:
    'Buy premium dry fruits online from NutyTales. Shop Kashmiri Mamra Badam, W180 Cashews, Kagzi Walnuts, Makhana, Signature Dry Fruits Gift Box & Gift Packs at wholesale and retail prices across India.',
  alternates: {
    canonical: 'https://nutytales.com/shop',
  },
  keywords: [
    'dry fruits online',
    'buy dry fruits online',
    'dry fruits gift box',
    'dry fruits gift pack',
    'dry fruits hamper',
    'mamra badam',
    'kashmiri dry fruits',
    'wholesale dry fruits',
    'shop almonds cashews online',
    'kashmir mamra badam online',
    'dry fruits wholesale shop',
    'kashmir walnuts online',
    'bihar makhana store',
    'pure kashmir saffron buy',
  ],
}

// Force dynamic rendering so /shop always reflects the latest catalog
export const dynamic = 'force-dynamic'

export default async function ShopPage({
  searchParams,
}: {
  searchParams?: Promise<{ category?: string; origin?: string; sort?: string }>
}) {
  const sp = searchParams ? await searchParams : {}
  return (
    <Suspense>
      <ShopCatalogClient
        initialCategory={sp.category}
        initialOrigin={sp.origin}
        initialSort={sp.sort}
      />
    </Suspense>
  )
}
