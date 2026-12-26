'use client'

import { useState, useEffect, useRef, FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { WHATSAPP_NUMBERS, DEFAULT_CONTACT_PHONE, FSSAI_NUMBER } from '@/lib/constants'
import { calculateDiscount } from '@/lib/coupons'
import { calculateShipping } from '@/lib/orders/pricing'
import { useAuth } from '@/context/AuthContext'
import { trackMetaEvent } from '@/lib/meta-pixel'
import { consolidateCart } from '@/lib/cart-utils'
import WhatsAppOrderButton from '@/components/common/WhatsAppOrderButton'

interface CartItem {
  productId: string
  name: string
  slug: string
  mode?: 'retail' | 'wholesale'
  sizeLabel?: string
  unitPrice?: number
  quantity: number
  totalPrice?: number
  price?: number
  formattedPrice?: string
  currency?: string
  variant?: string
  image?: string
  region?: string
}

export default function CheckoutPage() {
  const { user, profile, signInWithGoogle, openAuthModal, signOut } = useAuth()
  const [cart, setCart] = useState<CartItem[]>([])
  const [isLoaded, setIsLoaded] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [checkoutStep, setCheckoutStep] = useState<'address' | 'payment'>('address')
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null)
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false)
  const [placedOrderId, setPlacedOrderId] = useState<string>('')
  const [paymentId, setPaymentId] = useState<string | null>(null)
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const hasFiredInitiateCheckout = useRef(false)
  const hasFiredPurchase = useRef(false)
  const hasVerifiedCashfreeReturn = useRef(false)
  const cashfreeAttemptKeyRef = useRef<string | null>(null)

  const firePurchaseTracking = (
    orderId: string,
    valueInr: number,
    contentIds?: string[],
    numItems?: number
  ) => {
    if (!orderId || hasFiredPurchase.current) return
    const storageKey = `nt_purchase_fired_${orderId}`
    try {
      if (typeof window !== 'undefined' && sessionStorage.getItem(storageKey)) {
        hasFiredPurchase.current = true
        return
      }
      if (typeof window !== 'undefined') {
        sessionStorage.setItem(storageKey, '1')
      }
    } catch {
      // ignore storage errors
    }

    hasFiredPurchase.current = true
    const cleanValue = Math.max(0, Math.round(Number(valueInr || 0)))
    trackMetaEvent(
      'Purchase',
      {
        ...(contentIds && contentIds.length > 0 ? { content_ids: contentIds } : {}),
        content_type: 'product',
        value: cleanValue,
        currency: 'INR',
        ...(typeof numItems === 'number' && numItems > 0 ? { num_items: numItems } : {}),
      },
      `order_${orderId}`
    )
    if (
      typeof window !== 'undefined' &&
      typeof (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag === 'function'
    ) {
      const gtagFn = (window as unknown as { gtag: (...args: unknown[]) => void }).gtag
      gtagFn('event', 'purchase', {
        transaction_id: orderId,
        value: cleanValue > 0 ? cleanValue : 1.0,
        currency: 'INR',
        items: (contentIds || []).map((id) => ({ item_id: id })),
      })
      gtagFn('event', 'conversion', {
        send_to: 'AW-18633950705/fCNnCPumg8wdEPGLrrVF',
        value: cleanValue > 0 ? cleanValue : 1.0,
        currency: 'INR',
        transaction_id: orderId,
      })
    }
  }

  // Form state
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [pincode, setPincode] = useState('')
  const [addressLabel, setAddressLabel] = useState<'Home' | 'Office' | 'Other'>('Home')
  const [isB2B, setIsB2B] = useState(false)
  const [companyName, setCompanyName] = useState('')
  const [gstin, setGstin] = useState('')
  const isCashfreeDefault = false
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'cashfree' | 'neft' | 'cod' | 'whatsapp'>(
    isCashfreeDefault ? 'cashfree' : 'upi'
  )
  const [notes, setNotes] = useState('')
  const [hasAutoPopulated, setHasAutoPopulated] = useState(false)
  const [savedAddresses, setSavedAddresses] = useState<Array<{
    id: string
    label: string
    fullName: string
    phone: string
    email: string
    address: string
    city: string
    state: string
    pincode: string
    isDefault?: boolean
  }>>([])

  useEffect(() => {
    try {
      const itemId = new URLSearchParams(window.location.search).get('item_id')?.trim()
      if (!itemId || cart.length > 0) return
      import('@/lib/products-data').then(({ PRODUCTS }) => {
        for (const p of PRODUCTS) {
          if (p.variants && p.variants.length > 0) {
            const matchedV = p.variants.find((v) => `NT-${p.id}-${v.sizeG}g` === itemId)
            if (matchedV) {
              addToCart({
                productId: p.id,
                slug: p.slug,
                name: p.name,
                price: matchedV.retailPrice,
                quantity: 1,
                sizeLabel: matchedV.label,
                sizeG: matchedV.sizeG,
                image: p.image,
              })
              return
            }
          }
          if (`NT-${p.id}` === itemId) {
            addToCart({
              productId: p.id,
              slug: p.slug,
              name: p.name,
              price: p.retailPrice,
              quantity: 1,
              sizeLabel: p.variants?.[0]?.label || 'Standard',
              sizeG: p.variants?.[0]?.sizeG || 500,
              image: p.image,
            })
            return
          }
        }
      })
    } catch {}
  }, [cart.length, addToCart])

  useEffect(() => {
    try {
      const key = user?.uid ? `nt_saved_addresses_${user.uid}` : 'nt_saved_addresses_guest'
      const raw = localStorage.getItem(key)
      if (raw) {
        const list = JSON.parse(raw)
        if (Array.isArray(list) && list.length > 0) {
          setSavedAddresses(list)
          const def = list.find((a) => a.isDefault) || list[0]
          if (def && !address) {
            setFullName((p) => p || def.fullName || '')
            setPhone((p) => p || def.phone || '')
            setEmail((p) => p || def.email || '')
            setAddress((p) => p || def.address || '')
            setCity((p) => p || def.city || '')
            setState((p) => p || def.state || '')
            setPincode((p) => p || def.pincode || '')
            if (def.fullName && def.phone && def.pincode && def.address) {
              setCheckoutStep('payment')
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }, [user?.uid])

  useEffect(() => {
    try {
      const itemId = new URLSearchParams(window.location.search).get('item_id')?.trim()
      if (!itemId || cart.length > 0) return
      import('@/lib/products-data').then(({ PRODUCTS }) => {
        for (const p of PRODUCTS) {
          if (p.variants && p.variants.length > 0) {
            const matchedV = p.variants.find((v) => `NT-${p.id}-${v.sizeG}g` === itemId)
            if (matchedV) {
              addToCart({
                productId: p.id,
                slug: p.slug,
                name: p.name,
                price: matchedV.retailPrice,
                quantity: 1,
                sizeLabel: matchedV.label,
                sizeG: matchedV.sizeG,
                image: p.image,
              })
              return
            }
          }
          if (`NT-${p.id}` === itemId) {
            addToCart({
              productId: p.id,
              slug: p.slug,
              name: p.name,
              price: p.retailPrice,
              quantity: 1,
              sizeLabel: p.variants?.[0]?.label || 'Standard',
              sizeG: p.variants?.[0]?.sizeG || 500,
              image: p.image,
            })
            return
          }
        }
      })
    } catch {}
  }, [cart.length, addToCart])

  useEffect(() => {
    if (hasAutoPopulated && fullName.trim() && phone.trim() && pincode.trim() && address.trim()) {
      setCheckoutStep('payment')
    }
  }, [hasAutoPopulated])

  // 1. Initial Load & Auto-Populate from localStorage / past orders
  useEffect(() => {
    try {
      const itemId = new URLSearchParams(window.location.search).get('item_id')?.trim()
      if (!itemId || cart.length > 0) return
      import('@/lib/products-data').then(({ PRODUCTS }) => {
        for (const p of PRODUCTS) {
          if (p.variants && p.variants.length > 0) {
            const matchedV = p.variants.find((v) => `NT-${p.id}-${v.sizeG}g` === itemId)
            if (matchedV) {
              addToCart({
                productId: p.id,
                slug: p.slug,
                name: p.name,
                price: matchedV.retailPrice,
                quantity: 1,
                sizeLabel: matchedV.label,
                sizeG: matchedV.sizeG,
                image: p.image,
              })
              return
            }
          }
          if (`NT-${p.id}` === itemId) {
            addToCart({
              productId: p.id,
              slug: p.slug,
              name: p.name,
              price: p.retailPrice,
              quantity: 1,
              sizeLabel: p.variants?.[0]?.label || 'Standard',
              sizeG: p.variants?.[0]?.sizeG || 500,
              image: p.image,
            })
            return
          }
        }
      })
    } catch {}
  }, [cart.length, addToCart])

  useEffect(() => {
    try {
      // Check if returning from Razorpay Payment Link redirect
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search)
        if (urlParams.get('payment') === 'success') {
          const retOrderId = urlParams.get('orderId') || urlParams.get('razorpay_payment_link_id') || 'NT-ORD-CONFIRMED'
          const retPayId = urlParams.get('razorpay_payment_id') || urlParams.get('razorpay_payment_link_id') || undefined

          const rawPending = localStorage.getItem('nt_pending_order')
          let pendingTotal = 0
          let pendingContentIds: string[] = []
          let pendingNumItems = 0
          if (rawPending) {
            try {
              const pending = JSON.parse(rawPending)
              pendingTotal = Number(pending?.total || 0)
              if (Array.isArray(pending?.items)) {
                pendingContentIds = pending.items.map((item: any) => item.productId || item.slug).filter(Boolean)
                pendingNumItems = pending.items.reduce((acc: number, item: any) => acc + (item.quantity || 1), 0)
              }
              const completedRecord = { ...pending, paymentId: retPayId }
              localStorage.setItem('nt_last_order', JSON.stringify(completedRecord))
              const history = JSON.parse(localStorage.getItem('nt_order_history') || '[]')
              history.unshift(completedRecord)
              localStorage.setItem('nt_order_history', JSON.stringify(history.slice(0, 20)))
              localStorage.removeItem('nt_pending_order')
            } catch {}
          }

          firePurchaseTracking(retOrderId, pendingTotal, pendingContentIds, pendingNumItems)
          localStorage.removeItem('nt_cart')
          window.dispatchEvent(new Event('nt_cart_updated'))
          setPlacedOrderId(retOrderId)
          if (retPayId) setPaymentId(retPayId)
          setSubmitted(true)
          setIsLoaded(true)
          return
        }

        const cfOrderIdParam = urlParams.get('cf_order_id')
        if (cfOrderIdParam && !hasVerifiedCashfreeReturn.current) {
          hasVerifiedCashfreeReturn.current = true
          setIsSubmitting(true)
          fetch('/api/cashfree/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cfOrderId: cfOrderIdParam }),
          })
            .then(async (res) => {
              const data = await res.json()
              if (res.ok && data?.success) {
                const confirmedId = data.orderNumber || urlParams.get('order_number') || cfOrderIdParam
                const payId = data.cfPaymentId
                const rawPending = localStorage.getItem('nt_pending_order')
                let cfPendingTotal = 0
                let cfPendingIds: string[] = []
                let cfPendingQty = 0
                if (rawPending) {
                  try {
                    const pending = JSON.parse(rawPending)
                    cfPendingTotal = Number(pending?.total || 0)
                    if (Array.isArray(pending?.items)) {
                      cfPendingIds = pending.items.map((item: any) => item.productId || item.slug).filter(Boolean)
                      cfPendingQty = pending.items.reduce((acc: number, item: any) => acc + (item.quantity || 1), 0)
                    }
                    const completedRecord = {
                      ...pending,
                      orderId: confirmedId,
                      paymentId: payId,
                      paymentMethod: 'cashfree',
                    }
                    localStorage.setItem('nt_last_order', JSON.stringify(completedRecord))
                    const history = JSON.parse(localStorage.getItem('nt_order_history') || '[]')
                    history.unshift(completedRecord)
                    localStorage.setItem('nt_order_history', JSON.stringify(history.slice(0, 20)))
                    localStorage.removeItem('nt_pending_order')
                  } catch {}
                }
                firePurchaseTracking(confirmedId, cfPendingTotal, cfPendingIds, cfPendingQty)
                localStorage.removeItem('nt_cart')
                window.dispatchEvent(new Event('nt_cart_updated'))
                setPlacedOrderId(confirmedId)
                if (payId) setPaymentId(payId)
                setSubmitted(true)
                window.history.replaceState({}, '', '/checkout')
              } else {
                setPaymentError(
                  data?.error || 'Cashfree payment could not be verified. Please retry or contact support.'
                )
              }
            })
            .catch(() => {
              setPaymentError('Unable to verify Cashfree payment. Please refresh or contact support.')
            })
            .finally(() => {
              setIsSubmitting(false)
              setIsLoaded(true)
            })
          return
        }
      }

      const stored = localStorage.getItem('nt_cart')
      if (stored) {
        const parsed = JSON.parse(stored)
        const consolidated = consolidateCart(Array.isArray(parsed) ? parsed : [])
        setCart(consolidated)
        localStorage.setItem('nt_cart', JSON.stringify(consolidated))
      }
      const storedCoupon = localStorage.getItem('nt_applied_coupon')
      if (storedCoupon) {
        setAppliedCoupon(storedCoupon)
      }

      // Restore saved address or fallback to last completed order
      let saved: any = null
      const rawSaved = localStorage.getItem('nt_saved_address')
      if (rawSaved) {
        try {
          saved = JSON.parse(rawSaved)
        } catch {}
      }

      if (!saved) {
        const rawLast = localStorage.getItem('nt_last_order')
        if (rawLast) {
          try {
            const parsedLast = JSON.parse(rawLast)
            if (parsedLast.customer) saved = parsedLast.customer
          } catch {}
        }
      }

      if (saved) {
        if (saved.fullName) setFullName(saved.fullName)
        if (saved.phone) setPhone(saved.phone)
        if (saved.email) setEmail(saved.email)
        if (saved.address) setAddress(saved.address)
        if (saved.city) setCity(saved.city)
        if (saved.state) setState(saved.state)
        if (saved.pincode) setPincode(saved.pincode)
        if (saved.isB2B !== undefined) setIsB2B(Boolean(saved.isB2B))
        if (saved.companyName) setCompanyName(saved.companyName)
        if (saved.gstin) setGstin(saved.gstin)
        setHasAutoPopulated(true)
      }
    } catch {
      // fallback
    }
    setIsLoaded(true)
  }, [])

  // 2. Real-Time Auto-Saving: Saves on every field change so details are NEVER lost
  useEffect(() => {
    try {
      const itemId = new URLSearchParams(window.location.search).get('item_id')?.trim()
      if (!itemId || cart.length > 0) return
      import('@/lib/products-data').then(({ PRODUCTS }) => {
        for (const p of PRODUCTS) {
          if (p.variants && p.variants.length > 0) {
            const matchedV = p.variants.find((v) => `NT-${p.id}-${v.sizeG}g` === itemId)
            if (matchedV) {
              addToCart({
                productId: p.id,
                slug: p.slug,
                name: p.name,
                price: matchedV.retailPrice,
                quantity: 1,
                sizeLabel: matchedV.label,
                sizeG: matchedV.sizeG,
                image: p.image,
              })
              return
            }
          }
          if (`NT-${p.id}` === itemId) {
            addToCart({
              productId: p.id,
              slug: p.slug,
              name: p.name,
              price: p.retailPrice,
              quantity: 1,
              sizeLabel: p.variants?.[0]?.label || 'Standard',
              sizeG: p.variants?.[0]?.sizeG || 500,
              image: p.image,
            })
            return
          }
        }
      })
    } catch {}
  }, [cart.length, addToCart])

  useEffect(() => {
    if (!isLoaded) return
    const timer = setTimeout(() => {
      try {
        const addressData = {
          fullName,
          phone,
          email,
          address,
          city,
          state,
          pincode,
          isB2B,
          companyName,
          gstin,
        }
        localStorage.setItem('nt_saved_address', JSON.stringify(addressData))
        if (fullName || phone || address) {
          setHasAutoPopulated(true)
        }
      } catch {
        // ignore
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [fullName, phone, email, address, city, state, pincode, isB2B, companyName, gstin, isLoaded])

  // 3. Auto-fill details from Google / Firebase User profile
  useEffect(() => {
    try {
      const itemId = new URLSearchParams(window.location.search).get('item_id')?.trim()
      if (!itemId || cart.length > 0) return
      import('@/lib/products-data').then(({ PRODUCTS }) => {
        for (const p of PRODUCTS) {
          if (p.variants && p.variants.length > 0) {
            const matchedV = p.variants.find((v) => `NT-${p.id}-${v.sizeG}g` === itemId)
            if (matchedV) {
              addToCart({
                productId: p.id,
                slug: p.slug,
                name: p.name,
                price: matchedV.retailPrice,
                quantity: 1,
                sizeLabel: matchedV.label,
                sizeG: matchedV.sizeG,
                image: p.image,
              })
              return
            }
          }
          if (`NT-${p.id}` === itemId) {
            addToCart({
              productId: p.id,
              slug: p.slug,
              name: p.name,
              price: p.retailPrice,
              quantity: 1,
              sizeLabel: p.variants?.[0]?.label || 'Standard',
              sizeG: p.variants?.[0]?.sizeG || 500,
              image: p.image,
            })
            return
          }
        }
      })
    } catch {}
  }, [cart.length, addToCart])

  useEffect(() => {
    if (user) {
      const name = user.displayName || profile?.name
      if (name) setFullName((prev) => prev || name)

      const userEmail = user.email || profile?.email
      if (userEmail) setEmail((prev) => prev || userEmail)

      const userPhone = user.phoneNumber || profile?.phone
      if (userPhone) setPhone((prev) => prev || userPhone.replace('+91', ''))

      const p = profile as any
      if (p?.address) setAddress((prev) => prev || p.address)
      if (p?.city) setCity((prev) => prev || p.city)
      if (p?.state) setState((prev) => prev || p.state)
      if (p?.pincode) setPincode((prev) => prev || p.pincode)
      setHasAutoPopulated(true)
    }
  }, [user, profile])

  // 4. Google Customer Reviews Official Opt-In Integration (Merchant ID: 5903563107)
  useEffect(() => {
    try {
      const itemId = new URLSearchParams(window.location.search).get('item_id')?.trim()
      if (!itemId || cart.length > 0) return
      import('@/lib/products-data').then(({ PRODUCTS }) => {
        for (const p of PRODUCTS) {
          if (p.variants && p.variants.length > 0) {
            const matchedV = p.variants.find((v) => `NT-${p.id}-${v.sizeG}g` === itemId)
            if (matchedV) {
              addToCart({
                productId: p.id,
                slug: p.slug,
                name: p.name,
                price: matchedV.retailPrice,
                quantity: 1,
                sizeLabel: matchedV.label,
                sizeG: matchedV.sizeG,
                image: p.image,
              })
              return
            }
          }
          if (`NT-${p.id}` === itemId) {
            addToCart({
              productId: p.id,
              slug: p.slug,
              name: p.name,
              price: p.retailPrice,
              quantity: 1,
              sizeLabel: p.variants?.[0]?.label || 'Standard',
              sizeG: p.variants?.[0]?.sizeG || 500,
              image: p.image,
            })
            return
          }
        }
      })
    } catch {}
  }, [cart.length, addToCart])

  useEffect(() => {
    if (submitted && placedOrderId) {
      try {
        const estDeliveryDate = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
        const customerEmail = email || user?.email || 'care@nutytales.com'

        ;(window as any).renderOptIn = function () {
          if ((window as any).gapi) {
            ;(window as any).gapi.load('surveyoptin', function () {
              ;(window as any).gapi.surveyoptin.render({
                merchant_id: 5903563107,
                order_id: placedOrderId,
                email: customerEmail,
                delivery_country: 'IN',
                estimated_delivery_date: estDeliveryDate,
              })
            })
          }
        }

        const scriptId = 'google-customer-reviews-script'
        if (!document.getElementById(scriptId)) {
          const script = document.createElement('script')
          script.id = scriptId
          script.src = 'https://apis.google.com/js/platform.js?onload=renderOptIn'
          script.async = true
          script.defer = true
          document.body.appendChild(script)
        } else if ((window as any).renderOptIn) {
          ;(window as any).renderOptIn()
        }
      } catch (err) {
        console.warn('Google Customer Reviews opt-in error:', err)
      }
    }
  }, [submitted, placedOrderId, email, user])

  const handleGoogleQuickAuth = async () => {
    setIsGoogleSigningIn(true)
    try {
      await signInWithGoogle()
    } catch (err) {
      console.error('Checkout Google Sign-In error:', err)
    } finally {
      setIsGoogleSigningIn(false)
    }
  }

  const subtotal = cart.reduce((acc, item) => {
    const itemTotal = item.totalPrice ?? ((item.unitPrice ?? item.price ?? 0) * item.quantity)
    return acc + itemTotal
  }, 0)
  const discount = calculateDiscount(subtotal, appliedCoupon)
  const shipping = calculateShipping(subtotal, appliedCoupon)
  const estimatedTotal = Math.max(0, subtotal - discount + shipping)

  const whatsappPhone = (WHATSAPP_NUMBERS.SUPPORT || DEFAULT_CONTACT_PHONE).replace(/\D/g, '')

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && (window as any).Razorpay) {
        resolve(true)
        return
      }
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.async = true
      script.onload = () => resolve(true)
      script.onerror = () => resolve(false)
      document.body.appendChild(script)
    })
  }

  const loadCashfreeScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && (window as any).Cashfree) {
        resolve(true)
        return
      }
      const script = document.createElement('script')
      script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
      script.async = true
      script.onload = () => resolve(true)
      script.onerror = () => resolve(false)
      document.body.appendChild(script)
    })
  }

  const finalizeOrder = (confirmedOrderId: string, payId?: string, methodOverride?: string) => {
    setPlacedOrderId(confirmedOrderId)
    if (payId) setPaymentId(payId)

    const resolvedMethod =
      methodOverride || (payId ? 'razorpay_online' : paymentMethod)

    const fullOrderRecord = {
      orderId: confirmedOrderId,
      paymentId: payId,
      customer: {
        fullName,
        phone,
        email,
        address,
        city,
        state,
        pincode,
        isB2B,
        companyName: isB2B ? companyName : undefined,
        gstin: isB2B ? gstin : undefined,
      },
      items: cart,
      subtotal,
      shipping,
      total: estimatedTotal,
      paymentMethod: resolvedMethod,
      createdAt: new Date().toISOString(),
      estimatedDelivery: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    }

    try {
      localStorage.setItem('nt_last_order', JSON.stringify(fullOrderRecord))
      const history = JSON.parse(localStorage.getItem('nt_order_history') || '[]')
      history.unshift(fullOrderRecord)
      localStorage.setItem('nt_order_history', JSON.stringify(history.slice(0, 20)))
      localStorage.setItem(
        'nt_saved_address',
        JSON.stringify({ fullName, phone, email, address, city, state, pincode })
      )
    } catch {
      // ignore
    }

    // Fire single deduplicated Meta Purchase (matches CAPI event_id = `order_${confirmedOrderId}`) + Google Ads conversion
    firePurchaseTracking(
      confirmedOrderId,
      estimatedTotal,
      cart.map((item) => item.productId || item.slug),
      cart.reduce((acc, item) => acc + (item.quantity || 1), 0)
    )
    localStorage.removeItem('nt_cart')
    window.dispatchEvent(new Event('nt_cart_updated'))
    setIsSubmitting(false)
    setSubmitted(true)
  }

  useEffect(() => {
    try {
      const itemId = new URLSearchParams(window.location.search).get('item_id')?.trim()
      if (!itemId || cart.length > 0) return
      import('@/lib/products-data').then(({ PRODUCTS }) => {
        for (const p of PRODUCTS) {
          if (p.variants && p.variants.length > 0) {
            const matchedV = p.variants.find((v) => `NT-${p.id}-${v.sizeG}g` === itemId)
            if (matchedV) {
              addToCart({
                productId: p.id,
                slug: p.slug,
                name: p.name,
                price: matchedV.retailPrice,
                quantity: 1,
                sizeLabel: matchedV.label,
                sizeG: matchedV.sizeG,
                image: p.image,
              })
              return
            }
          }
          if (`NT-${p.id}` === itemId) {
            addToCart({
              productId: p.id,
              slug: p.slug,
              name: p.name,
              price: p.retailPrice,
              quantity: 1,
              sizeLabel: p.variants?.[0]?.label || 'Standard',
              sizeG: p.variants?.[0]?.sizeG || 500,
              image: p.image,
            })
            return
          }
        }
      })
    } catch {}
  }, [cart.length, addToCart])

  useEffect(() => {
    if (isLoaded && cart.length > 0 && !submitted && !hasFiredInitiateCheckout.current) {
      hasFiredInitiateCheckout.current = true
      trackMetaEvent('InitiateCheckout', {
        content_ids: cart.map((item) => item.productId || item.slug),
        content_type: 'product',
        value: estimatedTotal,
        currency: 'INR',
        num_items: cart.reduce((acc, item) => acc + (item.quantity || 1), 0),
      })
    }
  }, [isLoaded, cart, submitted, estimatedTotal])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setPaymentError(null)

    const generatedId = `NT-ORD-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`
    let confirmedOrderId = generatedId

    // Format order payload
    const orderPayload = {
      customer: {
        fullName,
        phone,
        email,
        address,
        city,
        state,
        pincode,
        isB2B,
        companyName: isB2B ? companyName : undefined,
        gstin: isB2B ? gstin : undefined,
      },
      paymentMethod,
      items: cart,
      subtotal,
      shipping,
      total: estimatedTotal,
      notes,
      referenceId: generatedId,
      createdAt: new Date().toISOString(),
    }

    // Attempt saving order in backend DB first
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload),
      })
      const data = await res.json()
      if (data?.orderId) {
        confirmedOrderId = data.orderId
      }
    } catch {
      // fallback to generated ID
    }

    // ── Cashfree Gateway Handler (Sandbox / Production) ──
    if (paymentMethod === 'cashfree') {
      try {
        const sdkLoaded = await loadCashfreeScript()
        if (!sdkLoaded || !(window as any).Cashfree) {
          setPaymentError('Unable to load Cashfree checkout SDK. Please try again.')
          setIsSubmitting(false)
          return
        }

        if (!cashfreeAttemptKeyRef.current) {
          cashfreeAttemptKeyRef.current = `cf_${confirmedOrderId}_${Date.now()}`
        }

        const createRes = await fetch('/api/cashfree/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: cart,
            couponCode: appliedCoupon,
            existingOrderNumber: confirmedOrderId,
            idempotencyKey: cashfreeAttemptKeyRef.current,
            customer: { fullName, phone, email, address, city, state, pincode, isB2B },
          }),
        })
        const createData = await createRes.json()
        if (!createRes.ok || !createData?.paymentSessionId) {
          setPaymentError(createData?.error || 'Failed to initiate Cashfree payment.')
          setIsSubmitting(false)
          return
        }

        const cashfree = (window as any).Cashfree({
          mode: createData.environment === 'production' ? 'production' : 'sandbox',
        })

        const result = await cashfree.checkout({
          paymentSessionId: createData.paymentSessionId,
          redirectTarget: '_modal',
        })

        if (result?.error) {
          setPaymentError(result.error.message || 'Cashfree payment was cancelled or failed.')
          setIsSubmitting(false)
          return
        }

        // Verify payment server-side before confirming order
        const verifyRes = await fetch('/api/cashfree/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cfOrderId: createData.cfOrderId }),
        })
        const verifyData = await verifyRes.json()
        if (!verifyRes.ok || !verifyData?.success) {
          setPaymentError(verifyData?.error || 'Payment verification failed. Please retry.')
          setIsSubmitting(false)
          return
        }

        finalizeOrder(verifyData.orderNumber || confirmedOrderId, verifyData.cfPaymentId, 'cashfree')
      } catch (err: any) {
        setPaymentError(err?.message || 'Cashfree checkout error. Please try again.')
      } finally {
        setIsSubmitting(false)
      }
      return
    }

    // ── Razorpay Gateway Handler (UPI / Cards / Net Banking) ──
    if (paymentMethod === 'upi') {
      // In-site Razorpay modal is preferred; skip external payment-link redirect
      if (false) {
        try {
        const linkRes = await fetch('/api/razorpay/payment-link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amountInr: estimatedTotal,
            orderId: confirmedOrderId,
            customer: { fullName, phone, email, address, city, state, pincode },
            notes: { referenceId: generatedId },
          }),
        })

        let linkData: any = null
        try {
          linkData = await linkRes.json()
        } catch {
          linkData = null
        }

        if (linkRes.ok && linkData?.success && linkData?.paymentLink) {
          // Store pending order in localStorage so it can be restored upon return
          const pendingOrderRecord = {
            orderId: confirmedOrderId,
            paymentId: linkData.id,
            customer: orderPayload.customer,
            items: cart,
            subtotal,
            shipping,
            total: estimatedTotal,
            paymentMethod: 'razorpay_online',
            createdAt: new Date().toISOString(),
          }
          localStorage.setItem('nt_pending_order', JSON.stringify(pendingOrderRecord))

          // Redirect seamlessly to official Razorpay payment page
          window.location.href = linkData.paymentLink
          return
        }
      } catch (linkErr) {
        console.warn('[PaymentLink Warning]', linkErr)
      }
      }

      // 1. First Priority: Razorpay Standard Modal (In-Site Checkout without leaving nutytales.com)
      const isScriptReady = await loadRazorpayScript()
      if (!isScriptReady) {
        setPaymentError('Could not load secure Razorpay gateway. Please check your internet connection and try again.')
        setIsSubmitting(false)
        return
      }

      try {
        const createRes = await fetch('/api/razorpay/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amountInr: estimatedTotal,
            currency: 'INR',
            receipt: confirmedOrderId.slice(0, 40),
            internalOrderId: confirmedOrderId,
            items: cart,
            couponCode: appliedCoupon,
            customer: orderPayload.customer,
            notes: {
              internal_order_id: confirmedOrderId,
              customer_name: fullName,
              customer_phone: phone,
              customer_email: email,
            },
          }),
        })

        let orderData: any = null
        try {
          orderData = await createRes.json()
        } catch {
          orderData = null
        }

        if (!createRes.ok || !orderData?.success || !orderData?.orderId) {
          const errMsg =
            orderData?.error ||
            `Gateway responded with status ${createRes.status}. Please try again or select Cash on Delivery.`
          setPaymentError(errMsg)
          setIsSubmitting(false)
          return
        }

        const razorpayKey = orderData.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID

        const options = {
          key: razorpayKey,
          amount: orderData.amount,
          currency: orderData.currency || 'INR',
          name: 'Nuty Tales',
          description: 'Premium Kashmiri Gourmet & Dry Fruits',
          image: '/favicon.ico',
          order_id: orderData.orderId,
          prefill: {
            name: fullName,
            email: email,
            contact: phone,
          },
          notes: {
            referenceId: generatedId,
            address: `${address}, ${city}, ${state} - ${pincode}`,
          },
          theme: {
            color: '#176B68',
          },
          modal: {
            ondismiss: () => {
              setIsSubmitting(false)
              if (phone.trim()) {
                fetch('/api/whatsapp/recovery', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    orderId: confirmedOrderId,
                    amountInr: estimatedTotal,
                    customerPhone: phone.trim(),
                    customerName: fullName.trim() || 'there',
                    customerEmail: email.trim() || undefined,
                    itemNames: orderPayload.items.map((i: any) => i.name),
                  }),
                }).catch(() => {})
              }
            },
          },
          handler: async (response: any) => {
            try {
              setIsSubmitting(true)
              const verifyRes = await fetch('/api/razorpay/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                  orderData: {
                    ...orderPayload,
                    referenceId: confirmedOrderId,
                    paymentId: response.razorpay_payment_id,
                    razorpayOrderId: response.razorpay_order_id,
                    status: 'PAID',
                  },
                }),
              })

              const verifyData = await verifyRes.json()
              if (verifyData.success) {
                finalizeOrder(verifyData.orderNumber || confirmedOrderId, response.razorpay_payment_id)
              } else {
                console.error('[Razorpay Verify Failed]', verifyData)
                setPaymentError(
                  `Payment verification issue. If your account was debited, reference ID: ${response.razorpay_payment_id}`
                )
                setIsSubmitting(false)
              }
            } catch {
              setPaymentError('Could not verify payment status. Please contact support.')
              setIsSubmitting(false)
            }
          },
        }

        const rzp = new (window as any).Razorpay(options)
        rzp.on('payment.failed', (resp: any) => {
          console.error('[Razorpay Payment Failed]', resp?.error)
          setPaymentError(resp?.error?.description || 'Payment was declined or cancelled. Please try again.')
          setIsSubmitting(false)
        })
        rzp.open()
        return
      } catch (err: any) {
        console.error('[Razorpay Checkout Error]', err)
        setPaymentError(err?.message || 'Could not connect to payment gateway. Please try again.')
        setIsSubmitting(false)
        return
      }
    }

    // For NEFT, COD, or WhatsApp:
    finalizeOrder(confirmedOrderId)
  }

  const buildWhatsAppRedirect = () => {
    const summary = cart
      .map((item) => `• ${item.name} (${item.sizeLabel}) × ${item.quantity} = ₹${item.totalPrice}`)
      .join('\n')

    const b2bInfo = isB2B ? `\n• *Company:* ${companyName}\n• *GSTIN:* ${gstin}` : ''
    const discountInfo = appliedCoupon && discount > 0 ? `\n• *Coupon (${appliedCoupon}):* -₹${discount}` : ''

    const text = encodeURIComponent(
      `Hello Nuty Tales! 👋\n\nI just placed order: *${placedOrderId || 'NEW ORDER'}*\n\n*Customer:* ${fullName} (${phone})\n*Delivery:* ${address}, ${city}, ${state} - ${pincode}${b2bInfo}\n*Payment Method:* ${paymentMethod.toUpperCase()}\n\n*Items:*\n${summary}\n\n*Subtotal:* ₹${subtotal}${discountInfo}\n*Shipping:* ${shipping === 0 ? 'FREE' : `₹${shipping}`}\n*Total Amount:* ₹${estimatedTotal}\n\nPlease share dispatch timeline and tracking details!`
    )

    return `https://wa.me/${whatsappPhone}?text=${text}`
  }

  if (!isLoaded) {
    return (
      <main className="min-h-screen bg-[#F7F2E8] pt-32 pb-24 flex items-center justify-center">
        <div className="text-center text-[#17233B]/60 text-sm">Preparing checkout...</div>
      </main>
    )
  }

  if (submitted) {
    const estDeliveryStr = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toLocaleDateString('en-IN', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    })

    return (
      <main className="min-h-screen bg-[#FDFBF7] pt-28 sm:pt-36 pb-24 text-[#17233B]">
        <div className="max-w-2xl mx-auto px-4 sm:px-6">
          <div className="bg-white rounded-3xl p-6 sm:p-10 border border-stone-200 shadow-sm text-center space-y-6">
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-700 text-2xl mx-auto flex items-center justify-center border border-emerald-200">
              ✓
            </div>

            <div className="space-y-2">
              <span className="text-xs uppercase font-bold tracking-widest text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 inline-block">
                Order Confirmed · Ready for Dispatch
              </span>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#17233B]">
                Thank you, {fullName || 'Valued Customer'}!
              </h1>
              <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                Your order is confirmed. Fresh packaging and nitrogen seal underway under Central FSSAI Lic. #{FSSAI_NUMBER}.
              </p>
            </div>

            {/* Order Reference Box */}
            <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 text-left text-xs space-y-2">
              <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                <span className="text-stone-500 uppercase font-bold text-[10px]">Order ID</span>
                <span className="font-mono font-bold text-[#17233B] text-sm">{placedOrderId}</span>
              </div>
              {paymentId && (
                <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                  <span className="text-emerald-700 uppercase font-bold text-[10px]">Payment Reference</span>
                  <span className="font-mono font-bold text-emerald-800 text-xs">{paymentId}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-stone-500">Estimated Delivery</span>
                <span className="font-bold text-emerald-800">{estDeliveryStr} (2-3 Days)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-500">Delivery Address</span>
                <span className="font-medium text-stone-800 text-right truncate max-w-[200px]">
                  {address}, {city} - {pincode}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-500">Total Amount</span>
                <span className="font-mono font-bold text-stone-900 text-sm">₹{estimatedTotal}</span>
              </div>
            </div>

            {paymentMethod === 'neft' && (
              <div className="bg-[#F7F2E8] p-4 rounded-2xl text-left border border-[#17233B]/10 text-xs space-y-2">
                <p className="font-bold text-[#17233B] uppercase tracking-wider text-[10px]">
                  B2B Bank Transfer / Corporate NEFT / RTGS:
                </p>
                <p className="text-stone-700 text-[11px] leading-relaxed">
                  Official bank remittance instructions and your Proforma Invoice will be transmitted directly to your verified business email ({email || 'provided at checkout'}) upon order verification by our corporate accounts desk.
                </p>
                <div className="text-[10px] text-stone-500 pt-1 border-t border-stone-200/60">
                  Beneficiary: <strong>Nuty Tales Commercial Accounts</strong> · Remittance verification within 2 business hours.
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-2 flex flex-col sm:flex-row justify-center gap-3">
              <Link
                href={`/orders/track?id=${placedOrderId}`}
                className="px-6 py-3.5 bg-[#17233B] hover:bg-[#203050] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition shadow-sm flex items-center justify-center gap-2"
              >
                <span>📦 Track Live Delivery</span>
                <span>→</span>
              </Link>
              <a
                href={buildWhatsAppRedirect()}
                target="_blank"
                rel="noopener noreferrer"
                className="px-6 py-3.5 bg-[#176B68] hover:bg-[#125350] text-white rounded-xl text-xs font-semibold uppercase tracking-wider transition shadow-sm flex items-center justify-center gap-2"
              >
                <span>💬 WhatsApp Updates</span>
              </a>
              <Link
                href="/shop"
                className="px-6 py-3.5 bg-white border border-stone-300 text-stone-700 hover:text-stone-900 rounded-xl text-xs font-semibold uppercase tracking-wider transition"
              >
                Continue Shopping
              </Link>
            </div>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#F7F2E8] pt-14 sm:pt-16 pb-10 text-[#17233B]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="border-b border-[#17233B]/10 pb-2 mb-3 flex items-baseline gap-2.5">
          <h1 className="font-serif text-lg sm:text-xl font-bold tracking-tight text-[#17233B]">
            Checkout & Delivery
          </h1>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#176B68]">
            · Final Step
          </span>
        </div>

        {cart.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-[#17233B]/10 max-w-xl mx-auto space-y-4">
            <p className="text-base text-[#17233B]/70">No items found in your basket.</p>
            <Link
              href="/shop"
              className="inline-block px-8 py-3.5 bg-[#176B68] text-white rounded-xl text-xs font-bold uppercase tracking-wider"
            >
              Start Shopping
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Left: Shipping & Billing Details (7 cols) */}
            <div className="lg:col-span-8 space-y-3">
              {/* Compact Amazon-Style 3-Step Progress Bar (hidden for single-screen express checkout) */}
              <div className="hidden rounded-xl bg-white border border-stone-200 px-3.5 py-2.5 items-center justify-between text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setCheckoutStep('address')}
                  className={`flex items-center gap-1.5 cursor-pointer ${checkoutStep === 'address' ? 'text-[#17233B]' : 'text-emerald-700'}`}
                >
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${checkoutStep === 'address' ? 'bg-[#17233B] text-white' : 'bg-emerald-600 text-white'}`}>
                    {checkoutStep === 'payment' ? '✓' : '1'}
                  </span>
                  <span>Address</span>
                </button>
                <span className="h-px flex-1 bg-stone-200 mx-2" />
                <div className={`flex items-center gap-1.5 ${checkoutStep === 'payment' ? 'text-[#17233B]' : 'text-stone-400'}`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${checkoutStep === 'payment' ? 'bg-[#17233B] text-white' : 'bg-stone-200 text-stone-600'}`}>
                    2
                  </span>
                  <span>Payment</span>
                </div>
                <span className="h-px flex-1 bg-stone-200 mx-2" />
                <div className="flex items-center gap-1.5 text-stone-400">
                  <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold bg-stone-200 text-stone-600">
                    3
                  </span>
                  <span>Confirm</span>
                </div>
              </div>

              {checkoutStep === 'payment' && (
                <div className="rounded-xl bg-white border border-stone-200 px-4 py-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-stone-900 truncate">
                      Delivering to {fullName || 'Guest'}{city ? `, ${city}` : ''}{pincode ? ` (${pincode})` : ''}
                    </p>
                    <p className="text-[11px] text-stone-500 truncate">{address}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCheckoutStep('address')}
                    className="text-xs font-semibold text-[#176B68] hover:underline shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                </div>
              )}

              {/* Delivery Address */}
              <div className={checkoutStep === 'address' ? 'bg-white rounded-2xl p-5 sm:p-6 border border-[#17233B]/10 shadow-sm space-y-5' : 'hidden'}>
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  <span className="text-[11px] font-semibold text-stone-500 mr-1">Save as:</span>
                  {(['Home', 'Office', 'Other'] as const).map((lbl) => {
                    const matched = savedAddresses.find((a) => a.label === lbl)
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => {
                          setAddressLabel(lbl)
                          if (matched) {
                            setFullName(matched.fullName || '')
                            setPhone(matched.phone || '')
                            setEmail(matched.email || '')
                            setAddress(matched.address || '')
                            setCity(matched.city || '')
                            setState(matched.state || '')
                            setPincode(matched.pincode || '')
                          }
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                          addressLabel === lbl
                            ? 'bg-[#17233B] text-white border-[#17233B]'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-stone-400'
                        }`}
                      >
                        {lbl === 'Home' ? '🏠 Home' : lbl === 'Office' ? '🏢 Office' : '📍 Other'}
                      </button>
                    )
                  })}
                </div>
                <div className="flex items-center justify-between border-b border-[#17233B]/10 pb-3">
                  <h2 className="font-serif text-xl font-bold text-[#17233B]">
                    1. Delivery Information
                  </h2>
                  <div className="flex items-center gap-2">
                    {hasAutoPopulated && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                        <span>✓</span> Auto-Saved
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-stone-500">
                      {user ? 'Member' : 'Guest'}
                    </span>
                  </div>
                </div>

                {/* Logged in vs Guest fast-track */}
                {user ? (
                  <div className="bg-emerald-50/80 border border-emerald-200/80 rounded-2xl p-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {user.photoURL || profile?.avatar_url ? (
                        <img
                          src={user.photoURL || profile?.avatar_url || ''}
                          alt={user.displayName || 'Account'}
                          className="w-10 h-10 rounded-full border border-emerald-300 object-cover shadow-2xs"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[#17233B] text-white flex items-center justify-center font-bold text-sm">
                          {(user.displayName || profile?.name || user.email || 'U')[0].toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-[#17233B]">
                            {user.displayName || profile?.name || 'Verified Member'}
                          </p>
                          <span className="text-[10px] text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded-full font-bold">
                            ✓ Profile Autofilled
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          {user.email || user.phoneNumber} · Member order tracking active
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={signOut}
                      className="text-[11px] font-bold text-stone-500 hover:text-stone-800 underline transition"
                    >
                      Sign out
                    </button>
                  </div>
                ) : (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl px-4 py-3 text-xs font-semibold text-emerald-900 space-y-1">
                    <div>⚡ Express Guest Checkout — No login required. Enter your delivery details below.</div>
                    <div className="text-[11px] text-emerald-800 font-medium">🚚 Free Shipping ₹1,500+ · 2–4 Day Express Delivery</div>
                  </div>
                )}

                {savedAddresses.length > 0 && (
                  <div className="space-y-2 pb-2">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-[#17233B]/70">
                      1-Click Saved Addresses
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {savedAddresses.map((sa) => (
                        <button
                          key={sa.id}
                          type="button"
                          onClick={() => {
                            setFullName(sa.fullName)
                            setPhone(sa.phone)
                            setEmail(sa.email)
                            setAddress(sa.address)
                            setCity(sa.city)
                            setState(sa.state)
                            setPincode(sa.pincode)
                          }}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                            address === sa.address && pincode === sa.pincode
                              ? 'bg-[#17233B] text-white border-[#17233B]'
                              : 'bg-white text-[#17233B] border-stone-200 hover:border-[#176B68]'
                          }`}
                        >
                          📍 {sa.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#17233B]/70 mb-1.5">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      autoComplete="name"
                      placeholder="e.g. Rahul Sharma"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#17233B]/20 text-sm focus:outline-none focus:border-[#176B68] focus:ring-1 focus:ring-[#176B68]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#17233B]/70 mb-1.5">
                      Phone Number (WhatsApp) *
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      autoComplete="tel"
                      inputMode="tel"
                      placeholder="e.g. 98110XXXXX"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#17233B]/20 text-sm focus:outline-none focus:border-[#176B68] focus:ring-1 focus:ring-[#176B68]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#17233B]/70 mb-1.5">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      inputMode="email"
                      placeholder="e.g. rahul@example.com"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#17233B]/20 text-sm focus:outline-none focus:border-[#176B68] focus:ring-1 focus:ring-[#176B68]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#17233B]/70 mb-1.5">
                      Address (Street / Building / Flat) *
                    </label>
                    <input
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      autoComplete="street-address"
                      placeholder="e.g. Flat 402, Lotus Boulevard, Sector 100"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#17233B]/20 text-sm focus:outline-none focus:border-[#176B68] focus:ring-1 focus:ring-[#176B68]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#17233B]/70 mb-1.5">
                      City *
                    </label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      autoComplete="address-level2"
                      placeholder="e.g. Noida / Srinagar / Patna"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#17233B]/20 text-sm focus:outline-none focus:border-[#176B68] focus:ring-1 focus:ring-[#176B68]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#17233B]/70 mb-1.5">
                      State *
                    </label>
                    <input
                      type="text"
                      required
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      autoComplete="address-level1"
                      placeholder="e.g. Uttar Pradesh / J&K / Bihar"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#17233B]/20 text-sm focus:outline-none focus:border-[#176B68] focus:ring-1 focus:ring-[#176B68]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#17233B]/70 mb-1.5">
                      Postal Code / PIN *
                    </label>
                    <input
                      type="text"
                      required
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      autoComplete="postal-code"
                      inputMode="numeric"
                      placeholder="e.g. 201301"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#17233B]/20 text-sm focus:outline-none focus:border-[#176B68] focus:ring-1 focus:ring-[#176B68]"
                    />
                  </div>
                  {paymentError && (
                    <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {paymentError}
                    </p>
                  )}
                </div>
              </div>

              {/* Payment Methods (hidden; defaults to Cards & UPI) */}
              <div className="hidden">
                <h2 className="font-serif text-sm sm:text-base font-bold text-[#17233B] border-b border-[#17233B]/10 pb-2">
                  2. Payment Method
                </h2>

                <div className="space-y-3">
                  {/* UPI / Cards */}
                  <label
                    className={`flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer transition-all ${
                      paymentMethod === 'upi'
                        ? 'border-[#176B68] bg-[#176B68]/5 ring-1 ring-[#176B68]'
                        : 'border-[#17233B]/10 hover:border-[#17233B]/20'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === 'upi'}
                      onChange={() => setPaymentMethod('upi')}
                      className="mt-1 text-[#176B68]"
                    />
                    <div>
                      <span className="font-semibold text-sm text-[#17233B] block">
                        Credit / Debit Cards, UPI &amp; Net Banking
                      </span>
                      <span className="text-xs text-stone-600 block mt-0.5">
                        Pay securely with Visa, Mastercard, RuPay, Amex Credit/Debit Cards, or UPI.
                      </span>
                    </div>
                  </label>

                  <details className="pt-1">
                    <summary className="text-xs font-semibold text-stone-500 hover:text-stone-800 cursor-pointer select-none py-1">
                      Other payment options (Alternate Gateway / B2B Bank Transfer / WhatsApp)
                    </summary>
                    <div className="space-y-3 pt-2">

                  {/* Cashfree */}
                  <label
                    className={`flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer transition-all ${
                      paymentMethod === 'cashfree'
                        ? 'border-[#176B68] bg-[#176B68]/5 ring-1 ring-[#176B68]'
                        : 'border-[#17233B]/10 hover:border-[#17233B]/20'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === 'cashfree'}
                      onChange={() => setPaymentMethod('cashfree')}
                      className="mt-1 text-[#176B68]"
                    />
                    <div>
                      <span className="font-semibold text-sm text-[#17233B] block">
                        Credit / Debit Cards, UPI &amp; Net Banking (Cashfree)
                      </span>
                      <span className="text-xs text-stone-600 block mt-0.5">
                        Pay securely via Cashfree Checkout (UPI, Cards, Wallets &amp; Net Banking).
                      </span>
                    </div>
                  </label>

                  {/* B2B NEFT / RTGS */}
                  <label
                    className={`flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer transition-all ${
                      paymentMethod === 'neft'
                        ? 'border-[#176B68] bg-[#176B68]/5 ring-1 ring-[#176B68]'
                        : 'border-[#17233B]/10 hover:border-[#17233B]/20'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === 'neft'}
                      onChange={() => setPaymentMethod('neft')}
                      className="mt-1 text-[#176B68]"
                    />
                    <div>
                      <span className="font-semibold text-sm text-[#17233B] block">
                        B2B Bank Transfer (NEFT / RTGS / IMPS)
                      </span>
                      <span className="text-xs text-stone-600 block mt-0.5">
                        Preferred for wholesale sacks, corporate orders, and invoices over ₹10,000.
                      </span>
                    </div>
                  </label>

                  {/* WhatsApp Direct */}
                  <label
                    className={`flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer transition-all ${
                      paymentMethod === 'whatsapp'
                        ? 'border-[#176B68] bg-[#176B68]/5 ring-1 ring-[#176B68]'
                        : 'border-[#17233B]/10 hover:border-[#17233B]/20'
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment"
                      checked={paymentMethod === 'whatsapp'}
                      onChange={() => setPaymentMethod('whatsapp')}
                      className="mt-1 text-[#176B68]"
                    />
                    <div>
                      <span className="font-semibold text-sm text-[#17233B] block">
                        Direct WhatsApp Concierge Confirmation
                      </span>
                      <span className="text-xs text-stone-600 block mt-0.5">
                        Verify stock with our Noida/Kashmir team and pay via QR code on WhatsApp (+91 9717161809).
                      </span>
                    </div>
                  </label>
                    </div>
                  </details>
                </div>

                <div className="pt-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#17233B]/70 mb-1.5">
                    Order Notes / Delivery Instructions (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Ring doorbell, deliver after 2 PM, or packaging notes"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#17233B]/20 text-xs focus:outline-none focus:border-[#176B68]"
                  />
                </div>
              </div>
            </div>

            {/* Right: Order Summary Card (5 cols) */}
            <div className="lg:col-span-4">
              <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#17233B]/10 shadow-sm sticky top-28 space-y-6">
                <h2 className="font-serif text-xl font-bold text-[#17233B] border-b border-[#17233B]/10 pb-4">
                  Basket Items ({cart.length})
                </h2>

                {/* Items preview */}
                <div className="max-h-64 overflow-y-auto space-y-3 pr-1">
                  {cart.map((item, idx) => {
                    const unit = item.unitPrice ?? item.price ?? 0
                    const lineTotal = item.totalPrice ?? unit * item.quantity
                    const updateItemQty = (delta: number) => {
                      const nextQty = item.quantity + delta
                      const nextCart =
                        nextQty <= 0
                          ? cart.filter((_, i) => i !== idx)
                          : cart.map((c, i) =>
                              i === idx
                                ? { ...c, quantity: nextQty, totalPrice: (c.unitPrice ?? c.price ?? 0) * nextQty, formattedPrice: undefined }
                                : c
                            )
                      setCart(nextCart)
                      localStorage.setItem('nt_cart', JSON.stringify(nextCart))
                      window.dispatchEvent(new Event('nt_cart_updated'))
                    }
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-xs py-1.5 border-b border-stone-100 last:border-none gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {item.image && (
                            <div className="relative w-8 h-8 rounded-md overflow-hidden bg-stone-100 flex-shrink-0">
                              <Image
                                src={item.image}
                                alt={item.name}
                                fill
                                className="object-contain p-0.5"
                              />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-[#17233B] block truncate">
                              {item.name}
                            </span>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[10px] text-stone-500 truncate">
                                {item.sizeLabel || item.variant || 'Standard Pack'}
                              </span>
                              <div className="inline-flex items-center border border-stone-200 rounded-md bg-stone-50">
                                <button
                                  type="button"
                                  onClick={() => updateItemQty(-1)}
                                  aria-label={`Decrease quantity of ${item.name}`}
                                  className="px-1.5 py-0.5 text-[11px] font-bold text-[#17233B] hover:bg-stone-200 rounded-l-md cursor-pointer"
                                >
                                  −
                                </button>
                                <span className="px-1.5 text-[11px] font-semibold text-[#17233B]">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateItemQty(1)}
                                  aria-label={`Increase quantity of ${item.name}`}
                                  className="px-1.5 py-0.5 text-[11px] font-bold text-[#17233B] hover:bg-stone-200 rounded-r-md cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="font-bold text-[#17233B]">
                            {item.formattedPrice || `₹${lineTotal.toLocaleString('en-IN')}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateItemQty(-item.quantity)}
                            aria-label={`Remove ${item.name}`}
                            className="text-stone-400 hover:text-red-600 text-xs font-bold px-1 cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="border-t border-[#17233B]/10 pt-4 space-y-2.5 text-xs text-[#17233B]/80">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-semibold text-[#17233B]">
                      ₹{subtotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                  {appliedCoupon && discount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>Coupon Discount ({appliedCoupon})</span>
                      <span>-₹{discount.toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Pan-India Delivery</span>
                    <span>
                      {shipping === 0 ? (
                        <span className="text-emerald-700 font-semibold">Complimentary</span>
                      ) : (
                        `₹${shipping}`
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-stone-500">
                    <span>GST (5% / 12% as applicable)</span>
                    <span>Included in total</span>
                  </div>
                  {subtotal < 999 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                      💡 <strong>Recommended ₹999+ order:</strong> Add ₹{(999 - subtotal).toLocaleString('en-IN')} more for better shipping value (Free Shipping at ₹1,500+).
                    </div>
                  )}
                  <div className="border-t border-[#17233B]/10 pt-3 flex justify-between items-baseline">
                    <span className="font-serif text-sm sm:text-base font-bold text-[#17233B]">Total Payable</span>
                    <span className="font-serif text-2xl font-bold text-[#176B68]">
                      ₹{estimatedTotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                {paymentError && (
                  <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <span className="text-sm shrink-0">⚠️</span>
                      <span className="leading-relaxed">{paymentError}</span>
                    </div>
                    <WhatsAppOrderButton
                      productName="NutyTales Order"
                      price={estimatedTotal}
                      failedOrderId={paymentId || 'PAYMENT_FAILED'}
                      label="Pay via WhatsApp UPI Link"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-4 bg-[#176B68] hover:bg-[#125350] disabled:bg-stone-300 text-white font-bold rounded-2xl text-xs uppercase tracking-widest shadow-md transition-colors cursor-pointer"
                >
                  {isSubmitting
                    ? paymentMethod === 'upi'
                      ? 'Connecting to Razorpay...'
                      : paymentMethod === 'cashfree'
                      ? 'Connecting to Cashfree...'
                      : 'Processing Order...'
                    : paymentMethod === 'upi'
                    ? `PAY ₹${estimatedTotal.toLocaleString('en-IN')} SECURELY`
                    : paymentMethod === 'cashfree'
                    ? `PAY ₹${estimatedTotal.toLocaleString('en-IN')} SECURELY`
                    : `Confirm Order — ₹${estimatedTotal.toLocaleString('en-IN')}`}
                </button>

                <p className="text-[9px] leading-tight text-center text-stone-400">
                  By confirming, you agree to Nuty Tales terms of sale. 100% Prepaid — No COD or Returns on food items. FSSAI Lic. {FSSAI_NUMBER}.
                </p>
              </div>
            </div>
            {/* Sticky Mobile PAY Bar on Payment Step */}
            {checkoutStep === 'payment' && cart.length > 0 && (
              <div className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 backdrop-blur border-t border-[#17233B]/15 px-4 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] flex items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-stone-500 block font-semibold">
                    Total Payable
                  </span>
                  <span className="font-serif text-lg font-bold text-[#176B68]">
                    ₹{estimatedTotal.toLocaleString('en-IN')}
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 max-w-[220px] py-3.5 bg-[#176B68] hover:bg-[#125350] disabled:bg-stone-300 text-white font-bold rounded-xl text-xs uppercase tracking-wider shadow-md transition-colors cursor-pointer"
                >
                  {isSubmitting
                    ? 'Connecting...'
                    : `PAY ₹${estimatedTotal.toLocaleString('en-IN')} →`}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </main>
  )
}
