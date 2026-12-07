import { PRODUCTS } from '@/lib/products-data'

export interface GrowthDecision {
  date: string
  biggestOpportunity: string
  top5Segments: string[]
  top3Products: { id: string; name: string; price: number; url: string }[]
  primaryFriction: string
  highestImpactZeroBudgetAction: string
  communityPilotLinks: { community: string; url: string }[]
  fourPmSnackSwitch: {
    concept: string
    officeProposition: string
    nonCashReferral: string
    organicMessages: string[]
  }
}

export function runZeroBudgetGrowthEngine(): GrowthDecision {
  const date = new Date().toISOString().slice(0, 10)
  const heroProducts = [
    PRODUCTS.find((p) => p.id === 'nt-office-pack') || PRODUCTS[0],
    PRODUCTS.find((p) => p.id === 'nt-kids-pack') || PRODUCTS[1],
    PRODUCTS.find((p) => p.id === 'mkh-001') || PRODUCTS[2],
  ].map((p) => ({
    id: p.id,
    name: p.name,
    price: p.retailPrice,
    url: `https://nutytales.com/shop/${p.slug}`,
  }))

  const communities = [
    'noida-sec128-wishtown',
    'noida-advant-navis-hr',
    'noida-stellar-it-park',
    'noida-lotus-boulevard',
    'noida-ats-hamlet',
    'delhi-ncr-runners-club',
    'noida-pilates-studios',
    'gurgaon-cyberhub-founders',
    'south-delhi-moms-tiffin',
    'existing-buyers-circle',
  ]

  const communityPilotLinks = communities.map((slug) => ({
    community: slug,
    url: `https://nutytales.com/shop/office-goers-daily-nutrition-pack?utm_source=community&utm_medium=organic&utm_campaign=4pm_snack_switch&utm_content=${slug}`,
  }))

  return {
    date,
    biggestOpportunity:
      'Recovering the 37.5% cancelled/abandoned checkouts (3 of 8 orders) + converting Sector 128–135 Noida office teams to the ₹1,950 Office Goers 30-Day Pack.',
    top5Segments: [
      'Cancelled / Incomplete Checkout Customers (consented phone/email)',
      'Previous Paid Buyers (repeat 30-day replenishment)',
      'Sector 128–135 Noida Corporate HR & Admin Leads',
      'Noida / NCR Apartment Society Parent Groups (Kids Pack ₹1,950)',
      'Local Fitness / Pilates Studios (Jumbo 6-Suta Makhana ₹1,699/kg)',
    ],
    top3Products: heroProducts,
    primaryFriction:
      'External Razorpay payment-link redirects + multi-step checkout friction caused 37.5% cancellation rate; now fixed locally with in-site Razorpay modal + auto-advance to PAY SECURELY.',
    highestImpactZeroBudgetAction:
      'Message 5 Sector 128 Noida office HR/founders offering same-day desk delivery of the ₹1,950 Office Goers 30-Day Pack (₹65/day) with zero delivery fee.',
    communityPilotLinks,
    fourPmSnackSwitch: {
      concept:
        'The 4 PM Snack Switch: Replace the 4 PM samosa/biscuit energy crash with a 30-second pre-portioned NutyTales sachet (₹65/day).',
      officeProposition:
        'Zero-cost office pantry upgrade: 30 pre-portioned sachets per box (₹1,950), same-day Sector 128 Noida desk drop, zero shipping fee.',
      nonCashReferral:
        '3-Family / 3-Desk Unlock: When 3 colleagues or 3 families order together using your community link, every box gets priority same-day dispatch + a complimentary collectible fridge magnet.',
      organicMessages: [
        '4 PM desk slump? Swap the samosa for 1 pre-portioned NutyTales sachet (Almonds, Cashews, Walnuts, Anjeer, Makhana) at ₹65/day.',
        'Noida Sector 128–135 teams: We are doing same-day desk drops of our 30-Day Office Goers Pack (₹1,950, Free Shipping) today.',
        'Parents: 7 natural goodies in 1 daily school-tiffin sachet + collectible magnet inside (₹1,950 for 30 days).',
      ],
    },
  }
}
