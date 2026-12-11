'use client'

import React, { useState } from 'react'
import {
  getProductReviews,
  getProductRatingSummary,
  type ProductReview,
} from '@/lib/reviews-data'

interface ProductReviewsSectionProps {
  productSlug: string
  productName: string
  categorySlug?: string
}

export default function ProductReviewsSection({
  productSlug,
  productName,
  categorySlug,
}: ProductReviewsSectionProps) {
  const initialReviews = getProductReviews(productSlug, categorySlug)
  const summary = getProductRatingSummary(productSlug, categorySlug)

  const [reviews, setReviews] = useState<ProductReview[]>(initialReviews)
  const [filter, setFilter] = useState<'all' | 'corporate' | '5star'>('all')
  const [showForm, setShowForm] = useState(false)
  const [author, setAuthor] = useState('')
  const [location, setLocation] = useState('')
  const [rating, setRating] = useState<5 | 4 | 3 | 2 | 1>(5)
  const [title, setTitle] = useState('')
  const [comment, setComment] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const filteredReviews = reviews.filter((rev) => {
    if (filter === 'corporate') return Boolean(rev.isCorporate)
    if (filter === '5star') return rev.rating === 5
    return true
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!author.trim() || !comment.trim()) return

    const newReview: ProductReview = {
      id: `rev-user-${Date.now()}`,
      productSlug,
      author: author.trim(),
      locationOrCompany: location.trim() || 'India',
      rating,
      title: title.trim() || `Great ${productName}`,
      comment: comment.trim(),
      variantLabel: 'Verified Order',
      date: 'Just now',
      verifiedBuyer: true,
    }

    setReviews([newReview, ...reviews])
    setAuthor('')
    setLocation('')
    setTitle('')
    setComment('')
    setRating(5)
    setShowForm(false)
    setSubmitted(true)
  }

  return (
    <section
      id="customer-reviews"
      className="mt-10 rounded-2xl border border-[#e5dfd3] bg-white p-5 sm:p-8 shadow-sm"
    >
      <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between border-b border-[#efe9dd] pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#b38632]">
            Verified Customer &amp; Corporate Reviews
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#14223b]">
            Trusted by Families &amp; Corporate Teams
          </h2>
          <div className="mt-2 flex items-center gap-3">
            <div className="flex items-center gap-1 text-[#d4a037]">
              {[1, 2, 3, 4, 5].map((star) => (
                <span
                  key={star}
                  className={`text-lg leading-none ${
                    star <= Math.round(summary.average)
                      ? 'text-[#d4a037]'
                      : 'text-gray-300'
                  }`}
                >
                  ★
                </span>
              ))}
            </div>
            <span className="text-lg font-bold text-[#14223b]">
              {summary.average.toFixed(1)}
            </span>
            <span className="text-sm text-gray-500">
              Based on {summary.count + (reviews.length - initialReviews.length)} verified reviews
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#14223b] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1e3358]"
        >
          <span className="text-[#d4a037]">★</span>
          {showForm ? 'Close Review Form' : 'Write a Review'}
        </button>
      </div>

      {submitted && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Thank you! Your review for <strong>{productName}</strong> has been posted below.
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="mt-6 rounded-xl border border-[#e5dfd3] bg-[#faf7f2] p-4 sm:p-5 space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#14223b] mb-1">
                Your Name *
              </label>
              <input
                type="text"
                required
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="e.g., Priya Sharma"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#14223b] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#14223b] mb-1">
                City or Company (Optional)
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Mumbai or Acme Corp"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#14223b] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#14223b] mb-1">
                Rating
              </label>
              <div className="flex items-center gap-1.5 py-1">
                {([5, 4, 3, 2, 1] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRating(val)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition ${
                      rating === val
                        ? 'border-[#14223b] bg-[#14223b] text-white'
                        : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {val} ★
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#14223b] mb-1">
                Review Headline
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Fresh quality and luxury tin!"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#14223b] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#14223b] mb-1">
              Your Review *
            </label>
            <textarea
              required
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share your experience with freshness, packaging, or gifting..."
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#14223b] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="rounded-lg bg-[#d4a037] px-5 py-2 text-sm font-bold text-[#14223b] hover:bg-[#c3912c] transition"
          >
            Submit Review
          </button>
        </form>
      )}

      {/* Filter Pills */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: `All Reviews (${reviews.length})` },
          {
            key: 'corporate',
            label: `Corporate Orders (${reviews.filter((r) => r.isCorporate).length})`,
          },
          {
            key: '5star',
            label: `5 Star (${reviews.filter((r) => r.rating === 5).length})`,
          },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key as 'all' | 'corporate' | '5star')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              filter === tab.key
                ? 'bg-[#14223b] text-white'
                : 'bg-[#f4efe6] text-[#14223b] hover:bg-[#e8e0d1]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Review Cards */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {filteredReviews.map((rev) => (
          <article
            key={rev.id}
            className="flex flex-col justify-between rounded-xl border border-[#ece6da] bg-[#fcfaf7] p-4 sm:p-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-0.5 text-[#d4a037]">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <span
                      key={star}
                      className={`text-sm leading-none ${
                        star <= rev.rating ? 'text-[#d4a037]' : 'text-gray-300'
                      }`}
                    >
                      ★
                    </span>
                  ))}
                </div>
                <span className="text-xs text-gray-400">{rev.date}</span>
              </div>

              <h3 className="mt-2.5 text-base font-bold text-[#14223b]">
                {rev.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-700">
                {rev.comment}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#efe9dd] pt-3 text-xs">
              <div>
                <span className="font-semibold text-[#14223b]">{rev.author}</span>
                <span className="text-gray-500"> · {rev.locationOrCompany}</span>
              </div>
              <div className="flex items-center gap-2">
                {rev.isCorporate && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#14223b]/10 px-2.5 py-0.5 font-semibold text-[#14223b]">
                    🏢 Corporate Order
                  </span>
                )}
                {rev.verifiedBuyer && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                    ✓ Verified
                  </span>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
