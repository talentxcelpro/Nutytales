import Link from 'next/link'
import { runMerchantFeedAudit } from '@/lib/merchant-audit'

export const dynamic = 'force-dynamic'

export default function GoogleGrowthDashboardPage() {
  const report = runMerchantFeedAudit()
  const criticalCount = report.issues.filter((i) => i.severity === 'critical').length
  const warningCount = report.issues.filter((i) => i.severity === 'warning').length

  return (
    <main className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#704B32]">
            Google Merchant Center &amp; Shopping Growth Engine
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#17233B]">
            NutyTales Google Growth Dashboard
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Merchant Center ID: <strong>5903563107</strong> · Verified Baseline (Nov 9 – Dec 6): <strong>221/221 Approved</strong> · <strong>352 Impressions</strong> · <strong>10 Clicks (2.8% CTR)</strong>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/api/feed/google-merchant"
            target="_blank"
            className="px-4 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50"
          >
            View XML Feed ↗
          </Link>
          <Link
            href="/admin"
            className="px-4 py-2 rounded-lg bg-[#17233B] text-white text-xs font-semibold hover:bg-black"
          >
            ← Admin Home
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white border border-stone-200 rounded-2xl p-4">
          <p className="text-[11px] font-semibold text-stone-500 uppercase">Base Products</p>
          <p className="text-2xl font-bold text-[#17233B] mt-1">{report.totalProducts}</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-2xl p-4">
          <p className="text-[11px] font-semibold text-stone-500 uppercase">Variant SKUs</p>
          <p className="text-2xl font-bold text-[#17233B] mt-1">{report.totalVariantSkus}</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-2xl p-4">
          <p className="text-[11px] font-semibold text-stone-500 uppercase">Feed-Ready SKUs</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{report.readySkus}</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-2xl p-4">
          <p className="text-[11px] font-semibold text-stone-500 uppercase">Feed Quality Score</p>
          <p className="text-2xl font-bold text-[#17233B] mt-1">{report.feedQualityScore}/100</p>
        </div>
        <div className="bg-white border border-stone-200 rounded-2xl p-4">
          <p className="text-[11px] font-semibold text-stone-500 uppercase">Issues</p>
          <p className="text-2xl font-bold text-amber-700 mt-1">
            {criticalCount} <span className="text-xs font-normal text-stone-500">crit / {warningCount} warn</span>
          </p>
        </div>
      </div>

      {/* Shopping Ads Readiness */}
      <section className="bg-[#FAF6EE] border border-[#EAE3D5] rounded-2xl p-6 space-y-3">
        <h2 className="font-serif text-lg font-bold text-[#17233B]">
          Google Shopping Ads Readiness (Pilot Blueprint)
        </h2>
        <div className="grid sm:grid-cols-3 gap-4 text-xs text-stone-700">
          <div className="bg-white rounded-xl p-4 border border-stone-200">
            <p className="font-bold text-[#17233B]">Break-Even ROAS</p>
            <p className="mt-1">~2.0x (based on ~50% gross margin after COGS, nitrogen packaging &amp; air shipping)</p>
          </div>
          <div className="bg-white rounded-xl p-4 border border-stone-200">
            <p className="font-bold text-[#17233B]">Recommended Pilot</p>
            <p className="mt-1">₹1,500/day Standard Shopping targeting 1 kg Nuts, 6-Suta Makhana, and ₹1,950 Daily Packs</p>
          </div>
          <div className="bg-white rounded-xl p-4 border border-stone-200">
            <p className="font-bold text-[#17233B]">Negative Keywords</p>
            <p className="mt-1">free, wholesale, job, salary, recipe, side effects, near me (for non-NCR)</p>
          </div>
        </div>
      </section>

      {/* Daily Report */}
      <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-3">
        <h2 className="font-serif text-lg font-bold text-[#17233B]">
          Daily Management Report
        </h2>
        <pre className="bg-stone-950 text-stone-100 p-4 rounded-xl text-xs overflow-x-auto leading-relaxed">
          {report.formattedReport}
        </pre>
      </section>
    </main>
  )
}
