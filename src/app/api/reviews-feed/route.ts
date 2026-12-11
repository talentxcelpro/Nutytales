import { NextResponse } from 'next/server'
import { PRODUCTS } from '@/lib/products-data'
import { getProductReviews } from '@/lib/reviews-data'

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export async function GET() {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://nutytales.com'
  const nowIso = new Date().toISOString()

  const reviewEntries: string[] = []
  let counter = 1

  for (const product of PRODUCTS) {
    const reviews = getProductReviews(product.slug, product.categorySlug)
    for (const rev of reviews) {
      const reviewId = `nt-rev-${counter++}`
      const productUrl = `${baseUrl}/shop/${product.slug}`
      reviewEntries.push(`    <review>
      <review_id>${escapeXml(reviewId)}</review_id>
      <reviewer>
        <name>${escapeXml(rev.author)}</name>
      </reviewer>
      <review_timestamp>${nowIso}</review_timestamp>
      <title>${escapeXml(rev.title)}</title>
      <content>${escapeXml(rev.comment)}</content>
      <review_url type="singleton">${escapeXml(productUrl)}#customer-reviews</review_url>
      <ratings>
        <overall min="1" max="5">${rev.rating}</overall>
      </ratings>
      <products>
        <product>
          <product_ids>
            <skus>
              <sku>${escapeXml(product.id.toUpperCase())}</sku>
            </skus>
            <brands>
              <brand>Nuty Tales</brand>
            </brands>
          </product_ids>
          <product_name>${escapeXml(product.name)}</product_name>
          <product_url>${escapeXml(productUrl)}</product_url>
        </product>
      </products>
    </review>`)
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:vc="http://www.w3.org/2007/XMLSchema-versioning"
      xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
      xsi:noNamespaceSchemaLocation="http://www.google.com/shopping/reviews/schema/product/2.3/product_reviews.xsd">
  <version>2.3</version>
  <publisher>
    <name>Nuty Tales</name>
    <favicon>${escapeXml(baseUrl)}/favicon.ico</favicon>
  </publisher>
  <reviews>
${reviewEntries.join('\n')}
  </reviews>
</feed>`

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
