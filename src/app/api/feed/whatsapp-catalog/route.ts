import { NextResponse } from 'next/server'
import { PRODUCTS } from '@/lib/products-data'
import { getWhatsAppImageUrl } from '@/lib/whatsapp/commerce-engine'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://nutytales.com'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function escapeXml(unsafe: string): string {
  if (!unsafe) return ''
  return unsafe
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Clean, deduplicated WhatsApp Catalog feed containing ONLY in-stock
 * NutyTales Foods & Nutrition products (no crafts, no clothing, no duplicate IDs).
 * Defaults to 1 primary SKU per product (~50-60 clean cards) for fast WhatsApp browsing.
 * Pass ?mode=variants to include every pack-size variant.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const includeVariants = searchParams.get('mode') === 'variants'

  const seenIds = new Set<string>()
  const items: string[] = []

  for (const product of PRODUCTS) {
    if (product.stockStatus === 'OUT_OF_STOCK') continue

    const imageUrl = getWhatsAppImageUrl(product, APP_URL) || `${APP_URL}/opengraph-image`
    const productUrl = `${APP_URL}/shop/${product.slug}`

    const variantsToEmit =
      includeVariants && product.variants?.length
        ? product.variants
        : product.variants?.length
        ? [product.variants[0]]
        : [{ label: 'Standard', sizeG: 0, retailPrice: product.retailPrice }]

    for (const v of variantsToEmit) {
      const id = v.sizeG ? `NT-${product.id}-${v.sizeG}g` : `NT-${product.id}`
      if (seenIds.has(id)) continue
      seenIds.add(id)

      const title = v.label && v.label !== 'Standard' ? `${product.name} (${v.label})` : product.name
      const price = `${Number(v.retailPrice || product.retailPrice).toFixed(2)} INR`
      const link = v.sizeG ? `${productUrl}?variant=${encodeURIComponent(v.label)}` : productUrl
      const shipping = Number(v.retailPrice || product.retailPrice) >= 1500 ? '0.00 INR' : '99.00 INR'

      items.push(`    <item>
      <g:id>${escapeXml(id)}</g:id>
      <g:item_group_id>NT-${escapeXml(product.id)}</g:item_group_id>
      <g:title>${escapeXml(title)}</g:title>
      <g:description>${escapeXml(product.shortDesc || product.name)} Origin: ${escapeXml(product.origin)}. Grade: ${escapeXml(product.grade || 'Premium')}.</g:description>
      <g:link>${escapeXml(link)}</g:link>
      <g:image_link>${escapeXml(imageUrl)}</g:image_link>
      <g:condition>new</g:condition>
      <g:availability>in_stock</g:availability>
      <g:price>${price}</g:price>
      <g:brand>NutyTales</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:google_product_category>Food, Beverages &amp; Tobacco &gt; Food Items &gt; Nuts &amp; Seeds</g:google_product_category>
      <g:product_type>${escapeXml(product.category)}</g:product_type>
      <g:shipping>
        <g:country>IN</g:country>
        <g:service>Express Delivery</g:service>
        <g:price>${shipping}</g:price>
      </g:shipping>
    </item>`)
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>NutyTales WhatsApp Catalog (Foods &amp; Nutrition)</title>
    <link>${APP_URL}</link>
    <description>Clean, deduplicated NutyTales Foods &amp; Nutrition catalog for WhatsApp Commerce (${items.length} items).</description>
${items.join('\n')}
  </channel>
</rss>`

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
    },
  })
}
