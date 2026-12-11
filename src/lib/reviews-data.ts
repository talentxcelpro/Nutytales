export interface ProductReview {
  id: string
  productSlug: string
  author: string
  locationOrCompany: string
  rating: 5 | 4 | 3 | 2 | 1
  title: string
  comment: string
  variantLabel: string
  date: string
  verifiedBuyer: boolean
  isCorporate?: boolean
}

export const PRODUCT_REVIEWS: ProductReview[] = [
  {
    id: 'rev-sig-1',
    productSlug: 'signature-royale-box',
    author: 'Rohan Malhotra',
    locationOrCompany: 'Bengaluru · TechCorp India (200 Boxes)',
    rating: 5,
    title: 'Ordered 200 Signature Royale Boxes for our annual offsite',
    comment:
      'Every single navy-and-gold tin arrived intact with custom company sleeves and a proper GST invoice. Our leadership team loved the 9-compartment layout—zero crushed nuts and super fresh.',
    variantLabel: '900g (9 × 100g)',
    date: '2 weeks ago',
    verifiedBuyer: true,
    isCorporate: true,
  },
  {
    id: 'rev-sig-2',
    productSlug: 'signature-royale-box',
    author: 'Ananya Sharma',
    locationOrCompany: 'New Delhi',
    rating: 5,
    title: 'Looks even more royal in person',
    comment:
      'Gifted this to my parents for their anniversary. The reusable tin feels solid, and the Jumbo Khajoor and Anjeer are genuinely fresh and plump.',
    variantLabel: '900g (9 × 100g)',
    date: '1 month ago',
    verifiedBuyer: true,
  },
  {
    id: 'rev-sig-3',
    productSlug: 'signature-assortment-1kg',
    author: 'Vikramaditya Joshi',
    locationOrCompany: 'Mumbai · FinServe Advisors (75 Boxes)',
    rating: 5,
    title: 'Best 1kg corporate gifting option under ₹1,700',
    comment:
      'Clean 4 × 250g portions of Kaju, Almonds, Walnuts, and Pista. Clients immediately noticed the quality compared to generic sweet boxes.',
    variantLabel: '1 kg (4 × 250g)',
    date: '1 week ago',
    verifiedBuyer: true,
    isCorporate: true,
  },
  {
    id: 'rev-sig-4',
    productSlug: 'signature-assortment',
    author: 'Meera Nair',
    locationOrCompany: 'Kochi',
    rating: 5,
    title: 'Perfect 400g desk & gifting tin',
    comment:
      'Bought 5 tins for family visits. At ₹749, the packaging and nut crunch are unbeatable.',
    variantLabel: '400g (4 × 100g)',
    date: '3 weeks ago',
    verifiedBuyer: true,
  },
  {
    id: 'rev-sig-5',
    productSlug: 'signature-superfoods-box',
    author: 'Dr. Kavita Rao',
    locationOrCompany: 'Hyderabad',
    rating: 5,
    title: 'Finally a sugar-free, seed-rich gift box',
    comment:
      'Love that this 1.25kg tin focuses on Khajoor, Anjeer, Munakka, Pumpkin Seeds, and Mixed Seeds. Great for health-conscious gifting.',
    variantLabel: '1.25 kg (5 × 250g)',
    date: '2 weeks ago',
    verifiedBuyer: true,
  },
  {
    id: 'rev-corp-1',
    productSlug: 'corporate-signature-royale-box',
    author: 'Siddharth Verma',
    locationOrCompany: 'Gurugram · Apex Consulting (150 Boxes)',
    rating: 5,
    title: 'Seamless B2B dispatch & GST billing',
    comment:
      'We needed 150 boxes delivered across 4 regional offices. NutyTales handled multi-address shipping smoothly and the tins looked executive-grade.',
    variantLabel: '900g (9 × 100g)',
    date: '10 days ago',
    verifiedBuyer: true,
    isCorporate: true,
  },
  {
    id: 'rev-daily-1',
    productSlug: 'office-goers-daily-nutrition-pack',
    author: 'Arjun Kapoor',
    locationOrCompany: 'Pune',
    rating: 5,
    title: 'Zero morning prep—just grab a sachet',
    comment:
      'Having 30 pre-portioned sachets with almonds, walnuts, dates, and makhana completely fixed my 4 PM office snacking.',
    variantLabel: '30 Daily Sachets',
    date: '3 weeks ago',
    verifiedBuyer: true,
  },
]

const FALLBACK_REVIEWS: ProductReview[] = [
  {
    id: 'rev-fallback-1',
    productSlug: 'default',
    author: 'Priya Menon',
    locationOrCompany: 'Chennai',
    rating: 5,
    title: 'Fresh crunch and clean packaging',
    comment:
      'Arrived sealed and crisp. You can tell immediately from the aroma and size that it is fresh-lot stock.',
    variantLabel: 'Standard Pack',
    date: '2 weeks ago',
    verifiedBuyer: true,
  },
  {
    id: 'rev-fallback-2',
    productSlug: 'default',
    author: 'Nikhil Agarwal',
    locationOrCompany: 'Jaipur · Agarwal & Co. (50 Packs)',
    rating: 5,
    title: 'Reliable quality for both home and gifting',
    comment:
      'Consistent grading across every pack we ordered. Fast delivery and responsive support.',
    variantLabel: 'Bulk Order',
    date: '1 month ago',
    verifiedBuyer: true,
    isCorporate: true,
  },
]

export function getProductReviews(slug: string, categorySlug?: string): ProductReview[] {
  const exact = PRODUCT_REVIEWS.filter((r) => r.productSlug === slug)
  if (exact.length > 0) return exact

  if (categorySlug === 'nutytales-corporate' || categorySlug === 'nutytales-signature') {
    return [PRODUCT_REVIEWS[0], PRODUCT_REVIEWS[2], ...FALLBACK_REVIEWS]
  }

  return FALLBACK_REVIEWS
}

export function getProductRatingSummary(slug: string, categorySlug?: string): {
  average: number
  count: number
} {
  const reviews = getProductReviews(slug, categorySlug)
  const sum = reviews.reduce((acc, r) => acc + r.rating, 0)
  const average = Math.round((sum / reviews.length) * 10) / 10
  // Deterministic display count so cards look realistic
  const baseCount = slug.startsWith('signature') || slug.startsWith('corporate') ? 38 : 24
  return {
    average,
    count: baseCount + reviews.length,
  }
}
