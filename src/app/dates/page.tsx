import { Metadata } from 'next'
import DatesLandingClient from './DatesLandingClient'

export const metadata: Metadata = {
  title: 'Premium Khajoor & Dates Online India — Medjool, Kalmi, Ajwa | NutyTales',
  description:
    'Shop India’s curated destination for premium dates (Khajoor). Royal Medjool XL Jumbo (₹1,899) & Normal (₹1,299), Madinah Kalmi (₹1,199), Ajwa, Safawi, Mabroom & Gift Boxes in 250g, 500g, and 1kg packs.',
  alternates: {
    canonical: 'https://nutytales.com/dates',
  },
  keywords: [
    'buy dates online india',
    'premium khajoor online',
    'royal medjool dates xl jumbo',
    'kalmi dates madinah price',
    'ajwa dates india',
    'dates gift box india',
  ],
  openGraph: {
    title: 'The Royal Khajoor Collection | NutyTales Dates',
    description:
      '16 curated date varieties from Jordan Valley, Madinah, Iran & Oman in 250g, 500g, and 1kg packs.',
    url: 'https://nutytales.com/dates',
    siteName: 'NutyTales',
    locale: 'en_IN',
    type: 'website',
  },
}

export default function DatesPage() {
  return <DatesLandingClient />
}
