import { PRODUCTS } from '@/lib/products-data'

export const revalidate = 3600

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export async function GET() {
  const baseUrl = 'https://nutytales.com'

  const items = PRODUCTS.map((product) => {
    const availability = product.stockStatus === 'OUT_OF_STOCK' ? 'out_of_stock' : 'in_stock'
    const rawImage = product.image || '/images/dates-box-250g.webp'
    const imageUrl = rawImage.startsWith('http')
      ? rawImage
      : `${baseUrl}${rawImage}`
    const productUrl = `${baseUrl}/shop/${product.slug}`

    return `
    <item>
      <g:id>${escapeXml(product.id)}</g:id>
      <g:title>${escapeXml(product.name)}</g:title>
      <g:description>${escapeXml(product.shortDesc)}</g:description>
      <g:link>${escapeXml(productUrl)}</g:link>
      <g:image_link>${escapeXml(imageUrl)}</g:image_link>
      <g:availability>${availability}</g:availability>
      <g:price>${product.retailPrice.toFixed(2)} INR</g:price>
      <g:brand>NutyTales</g:brand>
      <g:condition>new</g:condition>
      <g:product_type>${escapeXml(product.category)}</g:product_type>
      <g:google_product_category>Food, Beverages &amp; Tobacco &gt; Food Items &gt; Snack Foods &gt; Nuts &amp; Seeds</g:google_product_category>
      <g:identifier_exists>false</g:identifier_exists>
    </item>`
  }).join('')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>NutyTales — Premium Dry Fruits, Dates &amp; Saffron</title>
    <link>${baseUrl}</link>
    <description>Live Google Merchant Center product feed for NutyTales India.</description>${items}
  </channel>
</rss>`

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
