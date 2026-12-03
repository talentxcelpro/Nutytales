import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PRODUCTS, Product } from '@/lib/products-data'
import { APP_URL, FSSAI_NUMBER } from '@/lib/constants'
import ShopProductCard from '@/components/shop/ShopProductCard'

interface CollectionConfig {
  slug: string
  title: string
  h1: string
  metaTitle: string
  metaDescription: string
  originBadge: string
  intro: string
  guideHeading: string
  guideParagraphs: string[]
  filterFn: (p: Product) => boolean
  faqs: { q: string; a: string }[]
}

const COLLECTIONS: Record<string, CollectionConfig> = {
  'kashmiri-mamra-almonds': {
    slug: 'kashmiri-mamra-almonds',
    title: 'Kashmiri Mamra Almonds',
    h1: 'Original Kashmiri Mamra Almonds (Unpolished & High-Oil)',
    metaTitle: 'Buy Original Kashmiri Mamra Almonds 1kg | High-Oil Badam — Nuty Tales',
    metaDescription:
      'Shop 100% unpolished, single-origin Kashmiri Mamra Almonds with 50%+ natural oil potency. NABL lab-tested, FSSAI certified, and nitrogen-sealed for freshness.',
    originBadge: 'Budgam & Pulwama, Kashmir',
    intro:
      'Direct from snow-fed Kashmiri orchards, our Mamra Badam is unbleached, chemical-free, and naturally rich in vitamin E and heart-healthy monounsaturated oils.',
    guideHeading: 'Why Kashmiri Mamra Badam Commands a Premium',
    guideParagraphs: [
      'Unlike mass-market California almonds that are steam-pasteurized and uniform in shape, authentic Kashmiri Mamra almonds are concave, slightly irregular, and contain up to 50% natural almond oil—nearly double the oil content of standard varieties.',
      'Every batch is sourced directly from our Budgam procurement hub, hand-graded without artificial polishing, and nitrogen-flushed in food-grade pouches to preserve crunch and potency for 12 months.',
    ],
    filterFn: (p) => p.categorySlug === 'almonds',
    faqs: [
      {
        q: 'How do I identify original Kashmiri Mamra almonds?',
        a: 'Original Mamra almonds have a distinct boat-like concave shape, a slightly darker matte skin (never glossy or bleached), and release rich natural oil when crushed.',
      },
      {
        q: 'What is the price of Kashmiri Mamra almonds 1kg?',
        a: 'Our single-origin Kashmiri Mamra Almonds are available in 250g, 500g, and 1 kg packs, with bulk B2B tiers starting at 5 kg.',
      },
    ],
  },
  'mithila-jumbo-makhana': {
    slug: 'mithila-jumbo-makhana',
    title: 'Mithila Jumbo 6-Suta Makhana',
    h1: 'Mithila Jumbo 6-Suta Phool Makhana (Lotus Seeds)',
    metaTitle: 'Buy 6 Suta Jumbo Mithila Makhana 1kg | Wholesale & Retail — Nuty Tales',
    metaDescription:
      'Shop hand-graded 6 Suta Jumbo Phool Makhana directly from Mithila, Bihar wetlands. Crisp, non-GMO, high-protein fox nuts in nitrogen-sealed packs.',
    originBadge: 'Darbhanga & Mithila, Bihar',
    intro:
      'Sun-popped and hand-sieved to 6 Suta (20mm+) jumbo grade in Mithila, Bihar. Zero preservatives, naturally low-calorie, and ideal for fasting (vrat) or daily snacking.',
    guideHeading: 'Understanding 6-Suta Makhana Grading',
    guideParagraphs: [
      'Makhana is graded by diameter in "Suta" units. While economy grades (3–4 Suta) are smaller and denser, 6-Suta Jumbo Makhana represents the top 5% of the harvest—light, airy, and ultra-crisp.',
      'Our Patna aggregation hub sources directly from certified wetland farmers in Darbhanga and Madhubani, ensuring zero sulfur bleaching and consistent puffing.',
    ],
    filterFn: (p) => p.categorySlug === 'makhana',
    faqs: [
      {
        q: 'What does 6 Suta Makhana mean?',
        a: '6 Suta refers to the largest commercial grade of lotus seeds (20mm+ diameter), prized for its cloud-like crunch and low husk residue.',
      },
      {
        q: 'Do you offer wholesale pricing for 6 Suta Makhana?',
        a: 'Yes, we offer tiered B2B wholesale pricing starting from 5 kg up to 100+ kg directly from our Patna and Noida hubs.',
      },
    ],
  },
  'pampore-mongra-saffron': {
    slug: 'pampore-mongra-saffron',
    title: 'Pampore Mongra Saffron',
    h1: 'Pure Kashmiri Mongra Saffron (Grade A1 GI-Tagged)',
    metaTitle: 'Buy Pure Kashmiri Mongra Saffron 1g–5g | GI-Tagged Kesar — Nuty Tales',
    metaDescription:
      'Lab-tested Grade A1 Pampore Mongra Saffron with high crocin & safranal potency. Direct from Kashmir valley growers, vacuum-sealed in glass jars.',
    originBadge: 'Pampore, Kashmir',
    intro:
      'Harvested from the karewas (alluvial plateaus) of Pampore, Kashmir. Only the deep crimson stigma tips (Mongra) are selected for maximum aroma and natural coloring.',
    guideHeading: 'How to Verify Pure Kashmiri Mongra Kesar',
    guideParagraphs: [
      'True Mongra saffron consists exclusively of dark red stigma strands with zero yellow floral style. When steeped in warm water or milk, it releases a golden-amber hue gradually over 10–15 minutes rather than turning bright red instantly.',
      'Each Nuty Tales jar is NABL lab-tested for ISO 3632 Grade A1 crocin (color), picrocrocin (taste), and safranal (aroma) standards.',
    ],
    filterFn: (p) => p.categorySlug === 'saffron',
    faqs: [
      {
        q: 'What is the difference between Mongra and Lacha saffron?',
        a: 'Mongra contains only the pure red stigma tips with the highest crocin potency, whereas Lacha includes the yellow style attached to the stigma.',
      },
      {
        q: 'Is Nuty Tales saffron lab-tested?',
        a: 'Yes, every batch is tested for purity and packaged under Central FSSAI License #22724441000048.',
      },
    ],
  },
  'kashmiri-kagzi-walnuts': {
    slug: 'kashmiri-kagzi-walnuts',
    title: 'Kashmiri Kagzi Walnuts',
    h1: 'Kashmiri Kagzi Walnuts (Paper-Shell Akhrot & Kernels)',
    metaTitle: 'Buy Kashmiri Kagzi Walnuts Online | Paper-Shell Akhrot — Nuty Tales',
    metaDescription:
      'Shop GI-region Kashmiri Kagzi Akhrot and snow-white walnut halves. High omega-3, thin paper shell, direct from Budgam orchards.',
    originBadge: 'Budgam, Kashmir',
    intro:
      'Cold-climate Kashmiri Kagzi walnuts feature a paper-thin shell you can crack by hand, yielding buttery, light-amber kernels rich in plant-based Omega-3.',
    guideHeading: 'Why Snow-Fed Kashmir Walnuts Taste Better',
    guideParagraphs: [
      'Grown at 5,000+ ft in the Budgam and Kupwara valleys, Kashmiri walnuts mature slowly in crisp mountain air, developing a sweet, non-astringent finish without bitterness.',
      'We never bleach our in-shell walnuts with chlorine or sulfur—preserving both the natural shell patina and delicate kernel oils.',
    ],
    filterFn: (p) => p.categorySlug === 'walnuts',
    faqs: [
      {
        q: 'What does Kagzi Akhrot mean?',
        a: 'Kagzi means "paper-thin"—referring to the delicate shell of premium Kashmiri walnuts that can be cracked easily between your palms.',
      },
      {
        q: 'How should I store walnut kernels?',
        a: 'Store in an airtight container in a cool, dry place, or refrigerate for up to 12 months to preserve Omega-3 freshness.',
      },
    ],
  },
  'afghan-anjeer-figs': {
    slug: 'afghan-anjeer-figs',
    title: 'Afghan Anjeer & Dried Figs',
    h1: 'Royal Afghan Anjeer (Sun-Dried Wild Mountain Figs)',
    metaTitle: 'Buy Afghan Anjeer Price Per Kg | Jumbo Dried Figs — Nuty Tales',
    metaDescription:
      'Shop naturally sweet, zero-added-sugar Afghan Anjeer dried figs. High dietary fiber, soft-chewy texture, and nitrogen-sealed for freshness.',
    originBadge: 'Kandahar, Afghanistan',
    intro:
      'Sun-dried on mountain slopes without refined sugar, glucose syrup, or sulfur preservatives. Naturally rich in prebiotic fiber, calcium, and iron.',
    guideHeading: 'Selecting Unsulphured Afghan Anjeer',
    guideParagraphs: [
      'Authentic Afghan Anjeer has a natural golden-tan hue and soft, seed-rich interior. Overly bright, rubbery figs are often treated with sulfur dioxide or sugar washes.',
      'Soak 2–3 figs overnight in water for morning digestive wellness, or pair with Kashmiri walnuts and almonds for a balanced daily mineral boost.',
    ],
    filterFn: (p) => p.categorySlug === 'anjeer',
    faqs: [
      {
        q: 'Does Nuty Tales Afghan Anjeer contain added sugar?',
        a: 'No. Our Afghan Anjeer is 100% naturally sun-dried with zero added sugar, syrup, or artificial preservatives.',
      },
      {
        q: 'How many Anjeer figs should I eat daily?',
        a: '2 to 3 soaked figs per day is ideal for daily fiber, iron, and bone-health support.',
      },
    ],
  },
}

export async function generateStaticParams() {
  return Object.keys(COLLECTIONS).map((slug) => ({ slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const col = COLLECTIONS[slug]
  if (!col) return {}
  return {
    title: col.metaTitle,
    description: col.metaDescription,
    alternates: {
      canonical: `${APP_URL}/collections/${col.slug}`,
    },
  }
}

export default async function CollectionPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const col = COLLECTIONS[slug]
  if (!col) notFound()

  const items = PRODUCTS.filter(col.filterFn)

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: col.faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  }

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: APP_URL },
      { '@type': 'ListItem', position: 2, name: 'Shop', item: `${APP_URL}/shop` },
      {
        '@type': 'ListItem',
        position: 3,
        name: col.title,
        item: `${APP_URL}/collections/${col.slug}`,
      },
    ],
  }

  return (
    <main className="max-w-7xl mx-auto px-4 py-10 space-y-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      {/* Header */}
      <header className="space-y-3 border-b border-[#EAE3D5] pb-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#704B32]">
          <Link href="/" className="hover:underline">Home</Link>
          <span>/</span>
          <Link href="/shop" className="hover:underline">Shop</Link>
          <span>/</span>
          <span className="font-semibold text-[#17233B]">{col.title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="px-2.5 py-0.5 rounded-full bg-[#FAF5ED] border border-[#EAE3D5] text-[11px] font-semibold text-[#704B32]">
            ✦ {col.originBadge}
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-900">
            ✓ NABL Lab-Tested · FSSAI #{FSSAI_NUMBER}
          </span>
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#17233B]">
          {col.h1}
        </h1>
        <p className="text-sm sm:text-base text-stone-600 max-w-3xl leading-relaxed">
          {col.intro}
        </p>
      </header>

      {/* Product Grid */}
      <section>
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
          {items.map((product) => (
            <ShopProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* Buying Guide */}
      <section className="bg-[#FAF6EE] rounded-3xl border border-[#EAE3D5] p-6 sm:p-10 space-y-4">
        <h2 className="font-serif text-2xl font-bold text-[#17233B]">
          {col.guideHeading}
        </h2>
        {col.guideParagraphs.map((para, idx) => (
          <p key={idx} className="text-sm text-stone-700 leading-relaxed">
            {para}
          </p>
        ))}
      </section>

      {/* FAQs */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-bold text-[#17233B]">
          Frequently Asked Questions
        </h2>
        <div className="grid md:grid-cols-2 gap-4">
          {col.faqs.map((faq, idx) => (
            <div key={idx} className="rounded-2xl border border-[#EAE3D5] bg-white p-5 space-y-2">
              <h3 className="font-semibold text-sm text-[#17233B]">{faq.q}</h3>
              <p className="text-xs text-stone-600 leading-relaxed">{faq.a}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
