import { NextResponse } from 'next/server'
import { PRODUCTS } from '@/lib/products-data'
import { CLOTHING_PRODUCTS } from '@/lib/clothing-data'
import { CRAFT_PRODUCTS } from '@/lib/crafts-data'
import { getAllGifts } from '@/lib/gifting-marketplace-data'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://nutytales.com'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function escapeXml(unsafe: string): string {
  if (!unsafe) return ''
  return unsafe
    // Normalize pre-escaped entities to prevent double-escaping
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    // Cleanly escape all XML special characters
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const isGlobal = searchParams.get('region') === 'global'
  const formatFeedPrice = (inr: number) =>
    isGlobal ? `${((inr * 4.5) / 83.5).toFixed(2)} USD` : `${inr.toFixed(2)} INR`
  const renderShipping = (inr: number) =>
    isGlobal
      ? ['US', 'GB', 'AE', 'CA', 'AU', 'DE', 'FR']
          .map(
            (country) => `      <g:shipping>
        <g:country>${country}</g:country>
        <g:service>International Air Express</g:service>
        <g:price>25.00 USD</g:price>
      </g:shipping>`
          )
          .join('\n')
      : `      <g:shipping>
        <g:country>IN</g:country>
        <g:service>Express Surface / Air</g:service>
        <g:price>${inr >= 1500 ? '0.00 INR' : '99.00 INR'}</g:price>
      </g:shipping>`
  // 1. Food & Gourmet Harvest Items with Pack-Size Variants
  const foodItems: string[] = []

  for (const product of PRODUCTS) {
    const rawImage = product.image || (product.images && product.images[0]) || '/opengraph-image'
    const fullImageUrl = rawImage.startsWith('http') ? rawImage : `${APP_URL}${rawImage}`
    const productUrl = `${APP_URL}/shop/${product.slug}`
    const availability = product.stockStatus === 'OUT_OF_STOCK' ? 'out_of_stock' : 'in_stock'

    const googleCategory = product.slug.includes('saffron') || product.slug.includes('mongra')
      ? 'Food, Beverages &amp; Tobacco &gt; Food Items &gt; Seasonings &amp; Spices &gt; Herbs &amp; Spices'
      : product.slug.includes('honey')
      ? 'Food, Beverages &amp; Tobacco &gt; Food Items &gt; Sweeteners &gt; Honey'
      : 'Food, Beverages &amp; Tobacco &gt; Food Items &gt; Nuts &amp; Seeds'

    if (product.variants && product.variants.length > 0) {
      for (const v of product.variants) {
        const variantId = `NT-${product.id}-${v.sizeG}g`
        const variantUrl = `${productUrl}?variant=${encodeURIComponent(v.label)}`
        const variantTitle = `${product.name} (${v.label})`
        const variantPrice = formatFeedPrice(v.retailPrice)
        const weightString = v.sizeG >= 1000 ? `${(v.sizeG / 1000).toFixed(1)} kg` : `${v.sizeG} g`

        foodItems.push(`    <item>
      <g:id>${variantId}</g:id>
      <g:item_group_id>NT-${product.id}</g:item_group_id>
      <g:title>${escapeXml(variantTitle)}</g:title>
      <g:description>${escapeXml(product.shortDesc || product.longDesc || product.name)} Type: ${escapeXml(product.category)}. Origin: ${escapeXml(product.origin)}. Pack size: ${v.label}. Grade: ${escapeXml(product.grade || 'Premium Grade')}.</g:description>
      <g:link>${escapeXml(variantUrl)}</g:link>
      <g:image_link>${escapeXml(fullImageUrl)}</g:image_link>
      <g:condition>new</g:condition>
      <g:availability>${availability}</g:availability>
      <g:price>${variantPrice}</g:price>
      <g:brand>Nuty Tales</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:google_product_category>${googleCategory}</g:google_product_category>
      <g:product_type>Dry Fruits &gt; ${escapeXml(product.category)}</g:product_type>
      <g:shipping_weight>${weightString}</g:shipping_weight>
      ${renderShipping(v.retailPrice)}
    </item>`)
      }
    } else {
      const price = `${product.retailPrice.toFixed(2)} INR`
      foodItems.push(`    <item>
      <g:id>NT-${product.id}</g:id>
      <g:title>${escapeXml(product.name)}</g:title>
      <g:description>${escapeXml(product.shortDesc || product.longDesc || product.name)}</g:description>
      <g:link>${escapeXml(productUrl)}</g:link>
      <g:image_link>${escapeXml(fullImageUrl)}</g:image_link>
      <g:condition>new</g:condition>
      <g:availability>${availability}</g:availability>
      <g:price>${price}</g:price>
      <g:brand>Nuty Tales</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:google_product_category>${googleCategory}</g:google_product_category>
      <g:product_type>Dry Fruits &gt; ${escapeXml(product.category)}</g:product_type>
      <g:shipping>
        <g:country>IN</g:country>
        <g:service>Express Surface / Air</g:service>
        <g:price>0.00 INR</g:price>
      </g:shipping>
    </item>`)
    }
  }

  // 2. Crafts & Indian Handcrafted Heritage Apparel Items (56 SKUs)
  const seenCraftSlugs = new Set<string>()
  const craftList = []

  for (const item of CLOTHING_PRODUCTS) {
    if (!seenCraftSlugs.has(item.slug)) {
      seenCraftSlugs.add(item.slug)
      craftList.push(item)
    }
  }
  for (const item of CRAFT_PRODUCTS) {
    if (!seenCraftSlugs.has(item.slug)) {
      seenCraftSlugs.add(item.slug)
      craftList.push(item)
    }
  }

  const craftItems = craftList.map((item) => {
    const rawImage = item.image || (item as any).additionalImages?.[0] || '/opengraph-image'
    const fullImageUrl = rawImage.startsWith('http') ? rawImage : `${APP_URL}${rawImage}`
    const productUrl = `${APP_URL}/crafts/product/${item.slug}`
    const price = `${item.price.toFixed(2)} INR`
    const availability = (item as any).stockStatus === 'OUT_OF_STOCK' ? 'out_of_stock' : 'in_stock'
    const gender = (item as any).gender === 'men' ? 'male' : (item as any).gender === 'women' ? 'female' : 'unisex'
    const categoryLabel = (item as any).categoryLabel || (item as any).primaryCategory || (item as any).category || 'Handcrafted Ethnic Wear'

    return `    <item>
      <g:id>NT-CRF-${item.id}</g:id>
      <g:title>${escapeXml(item.name)}</g:title>
      <g:description>${escapeXml(item.shortDesc || (item as any).longDesc || item.name)}</g:description>
      <g:link>${escapeXml(productUrl)}</g:link>
      <g:image_link>${escapeXml(fullImageUrl)}</g:image_link>
      <g:condition>new</g:condition>
      <g:availability>${availability}</g:availability>
      <g:price>${price}</g:price>
      <g:brand>Nuty Tales Crafts</g:brand>
      <g:gender>${gender}</g:gender>
      <g:age_group>adult</g:age_group>
      <g:identifier_exists>no</g:identifier_exists>
      <g:google_product_category>Apparel &amp; Accessories &gt; Clothing &gt; Traditional &amp; Ethnic Wear</g:google_product_category>
      <g:product_type>Crafts &amp; Handlooms &gt; ${escapeXml(categoryLabel)}</g:product_type>
      <g:shipping>
        <g:country>IN</g:country>
        <g:service>Insured White-Glove Courier</g:service>
        <g:price>0.00 INR</g:price>
      </g:shipping>
    </item>`
  })

  // 3. Corporate & Luxury Gifting Hampers (12 SKUs)
  const giftList = getAllGifts()
  const giftItems = giftList.map((gift) => {
    const rawImage = gift.primaryImage || '/opengraph-image'
    const fullImageUrl = rawImage.startsWith('http') ? rawImage : `${APP_URL}${rawImage}`
    const productUrl = `${APP_URL}/gifting/product/${gift.slug}`
    const price = `${gift.price.toFixed(2)} INR`

    return `    <item>
      <g:id>NT-GFT-${gift.id}</g:id>
      <g:title>${escapeXml(gift.name)}</g:title>
      <g:description>${escapeXml(gift.shortDesc || (gift as any).description || gift.name)}</g:description>
      <g:link>${escapeXml(productUrl)}</g:link>
      <g:image_link>${escapeXml(fullImageUrl)}</g:image_link>
      <g:condition>new</g:condition>
      <g:availability>in_stock</g:availability>
      <g:price>${price}</g:price>
      <g:brand>Nuty Tales Gifting</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:google_product_category>Gifts &amp; Flowers &gt; Gift Baskets</g:google_product_category>
      <g:product_type>Gifting &gt; ${escapeXml(gift.categoryName || 'Luxury Gift Hampers')}</g:product_type>
      <g:shipping>
        <g:country>IN</g:country>
        <g:service>Insured Express Delivery</g:service>
        <g:price>0.00 INR</g:price>
      </g:shipping>
    </item>`
  })

  const allXmlItems = [...foodItems, ...craftItems, ...giftItems].join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>Nuty Tales — Single-Origin Himalayan Dry Fruits, GI Certified Crafts &amp; Luxury Gifting</title>
    <link>${APP_URL}</link>
    <description>Google Merchant Center Official Product Feed for Nuty Tales, Crafts &amp; Gifting</description>
${allXmlItems}
  </channel>
</rss>`

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
    },
  })
}
