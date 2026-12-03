'use client'

import React, { useState, useEffect } from 'react'

function getPincodeETA(pincode: string): { region: string; days: string } | null {
  if (!/^[1-9][0-9]{5}$/.test(pincode)) return null
  const prefix2 = parseInt(pincode.slice(0, 2), 10)

  // Delhi NCR & Noida Expressway belt
  if ([11, 12, 20].includes(prefix2)) {
    return { region: 'Delhi NCR Express Zone', days: '1–2 Business Days' }
  }
  // Tier-1 Metro Air Hubs (Mumbai, Pune, Hyd, Blr, Chennai, Kolkata)
  if ([40, 41, 50, 56, 60, 70].includes(prefix2)) {
    return { region: 'Metro Air Express', days: '2–3 Business Days' }
  }
  // North India Surface/Air Belt
  if (
    (prefix2 >= 13 && prefix2 <= 19) ||
    (prefix2 >= 21 && prefix2 <= 28) ||
    (prefix2 >= 30 && prefix2 <= 34)
  ) {
    return { region: 'North India Express', days: '2–3 Business Days' }
  }
  return { region: 'Pan-India Insured Air', days: '3–5 Business Days' }
}

export default function PanIndiaDeliveryWidget() {
  const [pincode, setPincode] = useState('')
  const [checkedPincode, setCheckedPincode] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [countdownText, setCountdownText] = useState('')

  // Persist user's pincode across PDP visits
  useEffect(() => {
    try {
      const saved = localStorage.getItem('nt_user_pincode')
      if (saved && /^[1-9][0-9]{5}$/.test(saved)) {
        setPincode(saved)
        setCheckedPincode(saved)
      }
    } catch {}
  }, [])

  // Live IST 2:00 PM cutoff timer
  useEffect(() => {
    const updateTimer = () => {
      const now = new Date()
      const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })
      const istNow = new Date(istString)

      const cutoff = new Date(istNow)
      cutoff.setHours(14, 0, 0, 0) // 2:00 PM IST cutoff

      const isSunday = istNow.getDay() === 0
      if (isSunday || istNow >= cutoff) {
        setCountdownText('Ships Tomorrow Morning via Insured Air')
        return
      }

      const diffMs = cutoff.getTime() - istNow.getTime()
      const hrs = Math.floor(diffMs / (1000 * 60 * 60))
      const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))
      setCountdownText(`Order within ${hrs}h ${mins}m for Today's Air Dispatch`)
    }

    updateTimer()
    const interval = setInterval(updateTimer, 60_000)
    return () => clearInterval(interval)
  }, [])

  const handleCheck = (e: React.FormEvent) => {
    e.preventDefault()
    if (!/^[1-9][0-9]{5}$/.test(pincode)) {
      setError('Enter a valid 6-digit Indian pincode')
      setCheckedPincode(null)
      return
    }
    setError('')
    setCheckedPincode(pincode)
    try {
      localStorage.setItem('nt_user_pincode', pincode)
    } catch {}
  }

  const eta = checkedPincode ? getPincodeETA(checkedPincode) : null

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50/80 p-3.5 my-4 space-y-3">
      {/* Live Dispatch Status */}
      <div className="flex items-center gap-2 text-xs font-medium text-emerald-900">
        <span className="inline-block w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
        <span>{countdownText || 'Insured Pan-India Air Dispatch'}</span>
      </div>

      {/* Pincode Checker */}
      <form onSubmit={handleCheck} className="flex items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={pincode}
          onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
          placeholder="Enter 6-digit Pincode"
          className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 transition"
        >
          Check
        </button>
      </form>

      {error && <p className="text-[11px] text-red-600">{error}</p>}

      {eta && (
        <div className="flex items-center justify-between text-xs pt-1 border-t border-stone-200/80">
          <span className="text-stone-600">
            Delivery to <strong className="text-stone-900">{checkedPincode}</strong> ({eta.region})
          </span>
          <span className="font-semibold text-emerald-800">{eta.days}</span>
        </div>
      )}
    </div>
  )
}
