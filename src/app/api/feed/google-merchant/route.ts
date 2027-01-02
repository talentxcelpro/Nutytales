import { NextResponse } from 'next/server'
import { PRODUCTS, getProductDynamicGallery } from '@/lib/products-data'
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
  const formatFeedPrice = (inr: number) => `${inr.toFixed(2)} INR`
  const renderShipping = (inr: number) =>
    isGlobal
      ? ['US', 'GB', 'AE', 'CA', 'AU', 'DE', 'FR']
          .map(
            (country) => `      <g:shipping>
        <g:country>${country}</g:country>
        <g:service>International Air Express</g:service>
        <g:price>0.00 INR</g:price>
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

    const gallery = getProductDynamicGallery(product)
    const additionalImagesXml = gallery
      .slice(1, 6)
      .map((img) => {
        const url = img.startsWith('http') ? img : `${APP_URL}${img}`
        return `      <g:additional_image_link>${escapeXml(url)}</g:additional_image_link>`
      })
      .join('\n')

    const flavour = product.slug.includes('pepper')
      ? 'Black Pepper'
      : product.slug.includes('roasted') || product.slug.includes('salted')
      ? 'Roasted & Salted'
      : product.slug.includes('chocolate')
      ? 'Chocolate'
      : 'Natural'

    const highlightsXml = [
      `Origin: ${product.origin}`,
      `Grade: ${product.grade || 'Premium Grade'}`,
      '100% Natural — No Added Sugar or Preservatives',
      'Hermetic Resealable Nitrogen-Flushed Pouch',
    ]
      .map((h) => `      <g:product_highlight>${escapeXml(h)}</g:product_highlight>`)
      .join('\n')

    if (product.variants && product.variants.length > 0) {
      const sortedVariants = [...product.variants].sort((a, b) => a.retailPrice - b.retailPrice)
      for (const v of sortedVariants) {
        const variantId = `NT-${product.id}-${v.sizeG}g`
        const variantUrl = `${productUrl}?variant=${encodeURIComponent(v.label)}`
        const variantTitle = `${product.name} (${v.label})`
        const variantPrice = formatFeedPrice(v.retailPrice)
        const weightString = v.sizeG >= 1000 ? `${(v.sizeG / 1000).toFixed(1)} kg` : `${v.sizeG} g`
        const unitMeasure = v.sizeG >= 1000 ? `${(v.sizeG / 1000).toFixed(0)}kg` : `${v.sizeG}g`
        const customLabel0 = v.sizeG <= 500 || v.retailPrice <= 1000 ? 'entry_pack' : 'high_ticket'
        const customLabel1 = v.retailPrice < 1000 ? 'under_1000' : v.retailPrice <= 1500 ? '1000_to_1500' : 'over_1500'

        foodItems.push(`    <item>
      <g:id>${variantId}</g:id>
      <g:item_group_id>NT-${product.id}</g:item_group_id>
      <g:title>${escapeXml(variantTitle)}</g:title>
      <g:description>${escapeXml(product.shortDesc || product.longDesc || product.name)} Type: ${escapeXml(product.category)}. Origin: ${escapeXml(product.origin)}. Weight: ${escapeXml(v.label)}. Flavour: ${escapeXml(flavour)}. Grade: ${escapeXml(product.grade || 'Premium Grade')}. Sugar content: No Added Sugar (100% Natural).</g:description>
      <g:link>${escapeXml(variantUrl)}</g:link>
      <g:image_link>${escapeXml(fullImageUrl)}</g:image_link>
${additionalImagesXml}
      <g:condition>new</g:condition>
      <g:availability>${availability}</g:availability>
      <g:price>${variantPrice}</g:price>
      <g:brand>Nuty Tales</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:google_product_category>${googleCategory}</g:google_product_category>
      <g:product_type>Dry Fruits &gt; ${escapeXml(product.category)}</g:product_type>
      <g:custom_label_0>${customLabel0}</g:custom_label_0>
      <g:custom_label_1>${customLabel1}</g:custom_label_1>
      <g:size>${escapeXml(v.label)}</g:size>
      <g:unit_pricing_measure>${unitMeasure}</g:unit_pricing_measure>
      <g:shipping_weight>${weightString}</g:shipping_weight>
${highlightsXml}
      <g:product_detail>
        <g:section_name>Specifications</g:section_name>
        <g:attribute_name>Weight</g:attribute_name>
        <g:attribute_value>${escapeXml(v.label)}</g:attribute_value>
      </g:product_detail>
      <g:product_detail>
        <g:section_name>Specifications</g:section_name>
        <g:attribute_name>Flavour</g:attribute_name>
        <g:attribute_value>${escapeXml(flavour)}</g:attribute_value>
      </g:product_detail>
      <g:product_detail>
        <g:section_name>Specifications</g:section_name>
        <g:attribute_name>Origin</g:attribute_name>
        <g:attribute_value>${escapeXml(product.origin)}</g:attribute_value>
      </g:product_detail>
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

  const onlyDryFruits = searchParams.get('category') === 'dryfruits'
  const allXmlItems = (onlyDryFruits ? foodItems : [...foodItems, ...craftItems, ...giftItems]).join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>${onlyDryFruits ? 'Nuty Tales — Dry Fruits, Dates, Nuts, Saffron &amp; Honey' : 'Nuty Tales — Single-Origin Himalayan Dry Fruits, GI Certified Crafts &amp; Luxury Gifting'}</title>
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
