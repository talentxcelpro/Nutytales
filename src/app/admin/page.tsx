'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/context/AuthContext'
import { deduplicateAdminOrders } from '@/lib/orders/razorpay-sync'

const ADMIN_EMAILS = ['arsh.wani@gmail.com', 'nexgennwelfare@gmail.com']

type OrderStatus = 'Pending' | 'Confirmed' | 'Packed' | 'Dispatched' | 'Delivered' | 'Cancelled' | 'Returned' | 'RTO'
type TrackingStage = 'Booked' | 'Picked Up' | 'In Transit' | 'Out for Delivery' | 'Delivered' | 'Failed' | 'Returned'

interface OrderItem {
  name: string
  quantity: number
  sizeLabel?: string
  unitPrice?: number
  totalPrice?: number
}

interface AdminOrder {
  id?: string
  orderId: string
  paymentId?: string
  razorpayOrderId?: string
  createdAt: string
  total: number
  subtotal?: number
  shipping?: number
  paymentMethod?: string
  status?: OrderStatus
  customer: {
    fullName: string
    phone: string
    email: string
    address: string
    city: string
    state: string
    pincode: string
  }
  items: OrderItem[]
  shipment?: {
    id?: string
    courier: string
    awb: string
    trackingUrl?: string
    stage: TrackingStage
    updatedAt: string
    history: Array<{ stage: TrackingStage; at: string }>
  }
  rtoStatus?: 'None' | 'Return Requested' | 'RTO Initiated' | 'Refunded'
}

interface CourierPartner {
  id: string
  name: string
  service: string
  trackingUrlTemplate: string
}

interface AuditEntry {
  id: string
  at: string
  actor: string
  action: string
  orderId?: string
}

const DEFAULT_COURIERS: CourierPartner[] = [
  { id: 'shadowfax', name: 'Shadowfax', service: 'Shadowfax 360 Express', trackingUrlTemplate: 'https://track.shadowfax.in/track?waybill={AWB}' },
  { id: 'delhivery', name: 'Delhivery Express', service: 'Air & Surface Pan-India', trackingUrlTemplate: 'https://www.delhivery.com/track/package/{AWB}' },
  { id: 'bluedart', name: 'BlueDart', service: 'Priority Air', trackingUrlTemplate: 'https://www.bluedart.com/tracking?trackFor=0&trackNo={AWB}' },
  { id: 'shiprocket', name: 'Shiprocket Aggregator', service: 'Multi-Courier', trackingUrlTemplate: 'https://shiprocket.co/tracking/{AWB}' },
  { id: 'dtdc', name: 'DTDC', service: 'Domestic Express', trackingUrlTemplate: 'https://www.dtdc.in/tracking.asp?strCnno={AWB}' },
]

export default function AdminDashboardPage() {
  const { user, openAuthModal, signOut } = useAuth()
  const [tab, setTab] = useState<'orders' | 'payments' | 'couriers' | 'customers' | 'returns' | 'audit'>('orders')
  const [kpiFilter, setKpiFilter] = useState<'all' | 'revenue' | 'pending' | 'paid' | 'cancelled' | 'returned' | 'aov'>('all')
  const [ordersPage, setOrdersPage] = useState(1)
  const ORDERS_PER_PAGE = 10
  const [showManualOrder, setShowManualOrder] = useState(false)
  const [syncingOrders, setSyncingOrders] = useState(false)
  const [manualForm, setManualForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    itemName: '',
    qty: 1,
    total: 0,
    paymentMethod: 'upi',
  })
  const [selectedDispatchItems, setSelectedDispatchItems] = useState<string[]>([])
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const visibleOrders = orders.filter(
    (o) => !(o.status === 'Cancelled' && Date.now() - new Date(o.createdAt).getTime() > 24 * 60 * 60 * 1000)
  )
  const [couriers, setCouriers] = useState<CourierPartner[]>(DEFAULT_COURIERS)
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([])
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null)
  const [printLabelOrder, setPrintLabelOrder] = useState<AdminOrder | null>(null)

  const handlePrintLabel = (order: AdminOrder) => {
    setPrintLabelOrder(order)
    setTimeout(() => {
      document.body.classList.add('printing-label')
      window.print()
      setTimeout(() => {
        document.body.classList.remove('printing-label')
      }, 300)
    }, 50)
  }
  const [awbInput, setAwbInput] = useState('')
  const [courierInput, setCourierInput] = useState('Shadowfax')
  const [newCourierName, setNewCourierName] = useState('')
  const [newCourierService, setNewCourierService] = useState('')
  const [newCourierUrl, setNewCourierUrl] = useState('')
  const [apiError, setApiError] = useState<string | null>(null)

  const userEmail = user?.email?.toLowerCase() ?? ''
  const isAdmin = ADMIN_EMAILS.includes(userEmail)

  const mapApiStatusToUi = (raw?: string): OrderStatus => {
    const s = (raw || '').toLowerCase()
    if (s === 'confirmed') return 'Confirmed'
    if (s === 'packed' || s === 'processing' || s === 'ready_to_ship') return 'Packed'
    if (s === 'shipped') return 'Dispatched'
    if (s === 'delivered') return 'Delivered'
    if (s === 'cancelled') return 'Cancelled'
    if (s === 'returned' || s === 'return_requested') return 'Returned'
    return 'Pending'
  }

  const toApiOrderStatus = (status: OrderStatus): string => {
    if (status === 'Dispatched') return 'shipped'
    if (status === 'RTO') return 'returned'
    return status.toLowerCase()
  }

  const loadData = async () => {
    try {
      const localOrders = JSON.parse(localStorage.getItem('nt_order_history') || '[]')
      const localList: AdminOrder[] = Array.isArray(localOrders) ? localOrders : []

      let serverList: AdminOrder[] = []
      try {
        const res = await fetch('/api/admin/orders', { cache: 'no-store' })
        if (res.ok) {
          const data = await res.json()
          const raw = Array.isArray(data) ? data : data?.orders || []
          serverList = raw.map((o: any) => ({
            id: o.id,
            orderId: o.order_number || o.orderId || o.order_id || o.id,
            paymentId: o.paymentId || o.payment_id || o.razorpay_payment_id || (o.payment_status === 'paid' ? 'paid' : undefined),
            razorpayOrderId: o.razorpay_order_id || o.razorpayOrderId || undefined,
            createdAt: o.createdAt || o.created_at || new Date().toISOString(),
            total: Number(o.total_amount ?? o.total ?? o.amount ?? 0),
            subtotal: Number(o.subtotal || 0),
            shipping: Number(o.shipping || 0),
            paymentMethod: o.paymentMethod || o.payment_method || 'razorpay_online',
            status: o.status || mapApiStatusToUi(o.order_status),
            customer: o.customer || (() => {
              const sa = typeof o.shipping_address === 'object' && o.shipping_address !== null ? o.shipping_address : {}
              return {
                fullName: sa.fullName || o.customer_name || o.fullName || 'Customer',
                phone: sa.phone || o.customer_phone || o.phone || '',
                email: sa.email || o.customer_email || o.email || '',
                address: sa.address || (typeof o.shipping_address === 'string' ? o.shipping_address : '') || o.address || '',
                city: sa.city || o.city || '',
                state: sa.state || o.state || '',
                pincode: sa.pincode || o.pincode || '',
              }
            })(),
            items: Array.isArray(o.items)
          ? o.items
          : Array.isArray(o.store_order_items)
          ? o.store_order_items.map((i: any) => ({
              name: i.product_name,
              sizeLabel: i.variant_label,
              quantity: i.quantity,
              unitPrice: i.unit_price,
              totalPrice: i.total_price,
            }))
          : [],
            shipment: o.shipment,
            rtoStatus: o.rtoStatus || 'None',
          }))
        } else if (res.status === 401 || res.status === 403) {
          setApiError('Admin API authorization failed (401/403). Verify your admin session token.')
        }
      } catch {
        setApiError('Unable to reach /api/admin/orders. Showing local orders only.')
      }

      const mergedMap = new Map<string, AdminOrder>()
      ;[...serverList, ...localList].forEach((o) => {
        if (o?.orderId && !mergedMap.has(o.orderId)) {
          mergedMap.set(o.orderId, o)
        }
      })
      setOrders(deduplicateAdminOrders(Array.from(mergedMap.values())))

      const savedCouriers = JSON.parse(localStorage.getItem('nt_admin_couriers') || 'null')
      if (Array.isArray(savedCouriers) && savedCouriers.length > 0) setCouriers(savedCouriers)
      const savedAudit = JSON.parse(localStorage.getItem('nt_admin_audit_logs') || '[]')
      setAuditLogs(Array.isArray(savedAudit) ? savedAudit : [])
    } catch {
      // Ignore storage errors
    }
  }

  useEffect(() => {
    if (!isAdmin) return
    loadData()
  }, [isAdmin])

  const logAction = (action: string, orderId?: string) => {
    const entry: AuditEntry = {
      id: `${Date.now()}`,
      at: new Date().toISOString(),
      actor: userEmail,
      action,
      orderId,
    }
    const next = [entry, ...auditLogs].slice(0, 100)
    setAuditLogs(next)
    localStorage.setItem('nt_admin_audit_logs', JSON.stringify(next))
  }

  const persistOrders = (next: AdminOrder[]) => {
    setOrders(next)
    localStorage.setItem('nt_order_history', JSON.stringify(next))
  }

  const updateOrderStatus = async (orderId: string, status: OrderStatus) => {
    setApiError(null)
    const target = orders.find((o) => o.orderId === orderId)
    const dbId = target?.id || orderId
    const next = orders.map((o) => (o.orderId === orderId ? { ...o, status } : o))
    persistOrders(next)
    logAction(`Order status changed to ${status}`, orderId)
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(dbId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderStatus: toApiOrderStatus(status) }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        setApiError(errData?.error || `Failed to update order status (${res.status})`)
      } else {
        await loadData()
      }
    } catch {
      setApiError('Network error while updating order status.')
    }
  }

  const assignShipment = async (orderId: string) => {
    const cleanAwb = awbInput.trim()
    if (!cleanAwb) return
    setApiError(null)
    const target = orders.find((o) => o.orderId === orderId)
    const dbId = target?.id || orderId
    const isEditing = Boolean(target?.shipment?.id)
    const selectedCourier = couriers.find((c) => c.name === courierInput)
    const resolvedTrackingUrl = selectedCourier?.trackingUrlTemplate?.includes('{AWB}')
      ? selectedCourier.trackingUrlTemplate.replace('{AWB}', encodeURIComponent(cleanAwb))
      : selectedCourier?.trackingUrlTemplate || ''
    const now = new Date().toISOString()
    const next = orders.map((o) =>
      o.orderId === orderId
        ? {
            ...o,
            status: (isEditing ? o.status || 'Dispatched' : 'Dispatched') as OrderStatus,
            shipment: {
              id: o.shipment?.id,
              courier: courierInput,
              awb: cleanAwb,
              trackingUrl: resolvedTrackingUrl || o.shipment?.trackingUrl,
              stage: (isEditing ? o.shipment?.stage || 'Picked Up' : 'Picked Up') as TrackingStage,
              updatedAt: now,
              history: o.shipment?.history?.length
                ? o.shipment.history
                : [{ stage: 'Picked Up' as TrackingStage, at: now }],
            },
          }
        : o
    )
    persistOrders(next)
    logAction(`${isEditing ? 'Updated' : 'Assigned'} ${courierInput} AWB ${cleanAwb}`, orderId)
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(dbId)}/shipments`, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isEditing
            ? {
                shipmentId: target?.shipment?.id,
                courierName: courierInput,
                trackingNumber: cleanAwb,
                trackingUrl: resolvedTrackingUrl || undefined,
              }
            : {
                courierName: courierInput,
                trackingNumber: cleanAwb,
                trackingUrl: resolvedTrackingUrl || undefined,
                shippingMethod: 'express_air',
              }
        ),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        setApiError(errData?.error || `Failed to save shipment (${res.status})`)
      } else {
        await loadData()
      }
    } catch {
      setApiError('Network error while saving shipment.')
    }
    setAwbInput('')
    setSelectedOrder(null)
  }

  const updateTrackingStage = async (orderId: string, stage: TrackingStage) => {
    setApiError(null)
    const target = orders.find((o) => o.orderId === orderId)
    const dbId = target?.id || orderId
    const now = new Date().toISOString()
    const next = orders.map((o) => {
      if (o.orderId !== orderId || !o.shipment) return o
      const status: OrderStatus =
        stage === 'Delivered' ? 'Delivered' : stage === 'Returned' ? 'RTO' : o.status || 'Dispatched'
      return {
        ...o,
        status,
        shipment: {
          ...o.shipment,
          stage,
          updatedAt: now,
          history: [...o.shipment.history, { stage, at: now }],
        },
      }
    })
    persistOrders(next)
    logAction(`Tracking updated to ${stage}`, orderId)
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(dbId)}/shipments`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shipmentId: target?.shipment?.id,
          stage,
        }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        setApiError(errData?.error || `Failed to update tracking stage (${res.status})`)
      } else {
        await loadData()
      }
    } catch {
      setApiError('Network error while updating tracking stage.')
    }
  }

  const syncShadowfaxLive = async (order: AdminOrder) => {
    setApiError(null)
    const dbId = order.id || order.orderId
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(dbId)}/shipments`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shipmentId: order.shipment?.id,
          action: 'sync',
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setApiError(data?.error || `Shadowfax live sync failed (${res.status})`)
        return
      }
      if (data?.sync?.reason === 'token_not_configured') {
        setApiError('Add SHADOWFAX_API_TOKEN in Cloudflare Secrets to pull live Shadowfax scans automatically.')
        return
      }
      logAction(
        `Synced Shadowfax live tracking (${data?.sync?.inserted || 0} new scan${data?.sync?.inserted === 1 ? '' : 's'})`,
        order.orderId
      )
      await loadData()
    } catch {
      setApiError('Network error while syncing Shadowfax tracking.')
    }
  }

  const updateRtoStatus = (orderId: string, rtoStatus: AdminOrder['rtoStatus']) => {
    const next = orders.map((o) => (o.orderId === orderId ? { ...o, rtoStatus } : o))
    persistOrders(next)
    logAction(`RTO/Refund status set to ${rtoStatus}`, orderId)
  }

  const addCourier = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCourierName.trim()) return
    const next = [
      ...couriers,
      {
        id: `${Date.now()}`,
        name: newCourierName.trim(),
        service: newCourierService.trim() || 'Standard',
        trackingUrlTemplate: newCourierUrl.trim() || 'https://nutytales.com/orders',
      },
    ]
    setCouriers(next)
    localStorage.setItem('nt_admin_couriers', JSON.stringify(next))
    logAction(`Added courier partner ${newCourierName.trim()}`)
    setNewCourierName('')
    setNewCourierService('')
    setNewCourierUrl('')
  }

  const stats = useMemo(() => {
    const totalOrders = orders.length
    const paidList = orders.filter((o) =>
      Boolean(o.paymentId || (o as any).razorpay_payment_id || (o as any).payment_status === 'paid')
    )
    const revenue = paidList.reduce((sum, o) => sum + (o.status === 'Cancelled' ? 0 : o.total || 0), 0)
    const paid = paidList.length
    const pending = orders.filter((o) => !o.status || o.status === 'Pending' || o.status === 'Confirmed').length
    const cancelled = orders.filter((o) => o.status === 'Cancelled').length
    const returned = orders.filter((o) => o.status === 'Returned' || o.status === 'RTO').length
    const aov = paid > 0 ? Math.round(revenue / paid) : 0
    return { totalOrders, revenue, paid, pending, cancelled, returned, aov }
  }, [orders])

  const paidOrders = useMemo(() => orders.filter((o) => Boolean(o.paymentId || (o as any).razorpay_payment_id || (o as any).payment_status === 'paid')), [orders])
  const paidRevenue = useMemo(
    () => paidOrders.reduce((sum, o) => sum + (o.total || 0), 0),
    [paidOrders]
  )

  const customers = useMemo(() => {
    const map = new Map<string, { name: string; phone: string; email: string; address: string; orders: number; spent: number }>()
    orders.forEach((o) => {
      const key = o.customer?.email || o.customer?.phone || o.orderId
      const existing = map.get(key)
      if (existing) {
        existing.orders += 1
        existing.spent += o.total || 0
      } else {
        map.set(key, {
          name: o.customer?.fullName || 'Guest',
          phone: o.customer?.phone || '',
          email: o.customer?.email || '',
          address: `${o.customer?.address || ''}, ${o.customer?.city || ''} ${o.customer?.pincode || ''}`,
          orders: 1,
          spent: o.total || 0,
        })
      }
    })
    return Array.from(map.values())
  }, [orders])

  if (!user || !isAdmin) {
    return (
      <main className="min-h-screen bg-[#FDFBF7] pt-28 pb-16 px-4 flex items-center justify-center">
        <div className="max-w-md w-full bg-white rounded-2xl border border-stone-200 p-6 text-center space-y-4 shadow-xs">
          <h1 className="font-serif text-2xl font-bold text-[#17233B]">
            NutyTales Admin Access
          </h1>
          <p className="text-xs text-stone-600">
            Restricted to authorized administrators (`arsh.wani@gmail.com`, `nexgennwelfare@gmail.com`).
          </p>
          {user ? (
            <div className="space-y-3">
              <p className="text-xs text-rose-700 font-semibold">
                Signed in as {user.email} (not authorized)
              </p>
              <button
                type="button"
                onClick={() => signOut()}
                className="px-4 py-2 rounded-xl bg-stone-100 text-xs font-semibold text-stone-800"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal()}
              className="px-5 py-2.5 rounded-xl bg-[#17233B] text-[#F3E5C8] text-xs font-semibold uppercase tracking-wider"
            >
              Sign In as Admin
            </button>
          )}
        </div>
        {/* Single-Order Printable Shipping Label (visible only during Print Label) */}
      {printLabelOrder && (
        <div id="printable-shipping-label" className="hidden print:block bg-white text-black p-5 border-2 border-black text-xs space-y-3">
          <div className="flex items-center justify-between border-b border-black pb-2">
            <div>
              <p className="font-bold text-base">NUTY TALES FOODS &amp; CRAFTS</p>
              <p className="text-[10px]">FSSAI Lic: 22724441000048 · Noida HQ (201304)</p>
            </div>
            <span className="font-mono font-bold text-xs border border-black px-2 py-0.5">
              {printLabelOrder.paymentMethod === 'COD'
                ? 'COD'
                : printLabelOrder.status === 'Confirmed' ||
                    printLabelOrder.status === 'Packed' ||
                    printLabelOrder.status === 'Dispatched' ||
                    printLabelOrder.status === 'Delivered' ||
                    Boolean(printLabelOrder.paymentId)
                  ? 'PREPAID · PAID'
                  : (printLabelOrder.status || 'PENDING').toUpperCase()}
            </span>
          </div>
          <div className="space-y-1">
            <p className="text-[10px] uppercase font-bold text-stone-600">Ship To:</p>
            <p className="font-bold text-sm">{printLabelOrder.customer?.fullName}</p>
            <p>{printLabelOrder.customer?.address || printLabelOrder.customer?.city || ''}</p>
            <p className="font-mono">Ph: {printLabelOrder.customer?.phone}</p>
          </div>
          <div className="border-t border-black pt-2 flex items-center justify-between">
            <span className="font-mono font-bold">#{printLabelOrder.orderId}</span>
            <span className="font-bold">Total: ₹{printLabelOrder.total}</span>
          </div>
          {printLabelOrder.shipment?.awb && (
            <div className="text-[11px] font-mono border-t border-black/30 pt-1.5">
              Courier: {printLabelOrder.shipment.courier} · AWB: {printLabelOrder.shipment.awb}
            </div>
          )}
        </div>
      )}
    </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#FDFBF7] pt-24 pb-16 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#704B32]">
              Admin Control Center · {userEmail}
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#17233B]">
              Sales, Orders &amp; Courier Dashboard
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-[#17233B]"
            >
              Print Report / Label
            </button>
            <Link
              href="/shop"
              className="px-3.5 py-2 rounded-xl bg-[#17233B] text-[#F3E5C8] text-xs font-semibold"
            >
              View Storefront →
            </Link>
            <button
              type="button"
              onClick={() => setShowManualOrder(true)}
              className="px-3.5 py-2 rounded-xl bg-[#176B68] hover:bg-[#125350] text-white text-xs font-semibold cursor-pointer"
            >
              + Create Manual Order
            </button>
            <button
              type="button"
              disabled={syncingOrders}
              onClick={async () => {
                setSyncingOrders(true)
                try {
                  const localOnly = JSON.parse(localStorage.getItem('nt_order_history') || '[]')
                  const list = Array.isArray(localOnly) ? localOnly : []
                  for (const o of list) {
                    if (!o?.orderId) continue
                    await fetch('/api/orders', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        referenceId: o.orderId,
                        orderId: o.orderId,
                        total: o.total,
                        paymentMethod: o.paymentMethod || 'upi',
                        paymentId: o.paymentId || undefined,
                        customer: o.customer,
                        items: o.items,
                      }),
                    }).catch(() => {})
                  }
                } finally {
                  setSyncingOrders(false)
                }
              }}
              className="px-3.5 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-[#17233B] cursor-pointer disabled:opacity-50"
            >
              {syncingOrders ? 'Syncing...' : 'Sync Local Orders'}
            </button>
          </div>
        </div>

        {/* API Error Banner */}
        {apiError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center justify-between gap-3">
            <span>{apiError}</span>
            <button
              type="button"
              onClick={() => setApiError(null)}
              className="font-semibold underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Sales KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { id: 'revenue' as const, label: 'Revenue', value: `₹${stats.revenue.toLocaleString('en-IN')}` },
            { id: 'all' as const, label: 'Total Orders', value: stats.totalOrders },
            { id: 'pending' as const, label: 'Pending', value: stats.pending },
            { id: 'paid' as const, label: 'Paid (Online)', value: stats.paid },
            { id: 'cancelled' as const, label: 'Cancelled', value: stats.cancelled },
            { id: 'returned' as const, label: 'Returned / RTO', value: stats.returned },
            { id: 'aov' as const, label: 'Avg Order Value', value: `₹${stats.aov.toLocaleString('en-IN')}` },
          ].map((kpi) => {
            const isActive =
              (kpi.id === 'returned' && tab === 'returns') ||
              (kpi.id === 'paid' && tab === 'payments') ||
              (tab === 'orders' && kpiFilter === kpi.id)
            return (
              <button
                key={kpi.label}
                type="button"
                onClick={() => {
                  if (kpi.id === 'returned') {
                    setKpiFilter('returned')
                    setTab('returns')
                  } else if (kpi.id === 'paid') {
                    setKpiFilter('paid')
                    setTab('payments')
                  } else {
                    setKpiFilter(kpi.id)
                    setTab('orders')
                  }
                }}
                className={`text-left bg-white rounded-xl border p-3.5 transition cursor-pointer hover:border-[#176B68]/60 hover:shadow-sm ${
                  isActive ? 'border-[#176B68] ring-2 ring-[#176B68]/20' : 'border-stone-200/80'
                }`}
              >
                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  {kpi.label}
                </p>
                <p className="text-lg font-bold text-[#17233B] mt-1">{kpi.value}</p>
              </button>
            )
          })}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
          {[
            { id: 'orders', label: 'Orders & Dispatch' },
            { id: 'payments', label: `Payment Made (${stats.paid})` },
            { id: 'couriers', label: 'Courier Partners' },
            { id: 'customers', label: 'Customers' },
            { id: 'returns', label: 'Returns & RTO' },
            { id: 'audit', label: 'Audit Logs' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-[#17233B] text-[#F3E5C8]'
                  : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Payment Made Tab */}
        {tab === 'payments' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  Verified Paid Orders
                </p>
                <p className="text-xl font-bold text-emerald-900 mt-1">{paidOrders.length}</p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Total Received (Online)
                </p>
                <p className="text-xl font-bold text-[#17233B] mt-1">
                  ₹{paidRevenue.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Awaiting Dispatch (No AWB)
                </p>
                <p className="text-xl font-bold text-amber-700 mt-1">
                  {paidOrders.filter((o) => !o.shipment?.awb && o.status !== 'Delivered' && o.status !== 'Cancelled').length}
                </p>
              </div>
            </div>

            {paidOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-sm text-stone-500">
                No verified paid online orders yet.
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Order</th>
                      <th className="p-3">Customer</th>
                      <th className="p-3">Items</th>
                      <th className="p-3">Payment Ref</th>
                      <th className="p-3">Amount</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Dispatch / AWB</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paidOrders.map((order) => (
                      <tr key={order.orderId} className="border-b border-stone-100 last:border-none align-top">
                        <td className="p-3 whitespace-nowrap">
                          <span className="font-mono font-bold text-[#17233B] block">#{order.orderId}</span>
                          <span className="text-[11px] text-stone-500">
                            {new Date(order.createdAt).toLocaleString('en-IN')}
                          </span>
                        </td>
                        <td className="p-3">
                          <p className="font-semibold text-[#17233B]">{order.customer?.fullName}</p>
                          <p className="text-stone-600 flex items-center gap-1.5">
                            <span>{order.customer?.phone}</span>
                            {order.customer?.phone && (
                              <a
                                href={`https://wa.me/${order.customer.phone.replace(/\D/g, '').slice(-10).padStart(12, '91')}?text=${encodeURIComponent(
                                  `Hi ${order.customer.fullName || 'there'}, your NutyTales order #${order.orderId} is confirmed!`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] font-semibold text-emerald-700 underline"
                              >
                                WhatsApp
                              </a>
                            )}
                          </p>
                          <p className="text-[11px] text-stone-500">{order.customer?.email}</p>
                          <p className="text-[11px] text-stone-600 mt-0.5">
                            {[order.customer?.address, order.customer?.city, order.customer?.state, order.customer?.pincode].filter(Boolean).join(', ')}
                          </p>
                        </td>
                        <td className="p-3">
                          {order.items?.map((item, idx) => (
                            <p key={idx} className="text-stone-700">
                              {item.quantity} × {item.name} {item.sizeLabel ? `(${item.sizeLabel})` : ''}
                            </p>
                          ))}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800">
                            {order.paymentMethod || 'Online'} · Paid
                          </span>
                          {order.paymentId && order.paymentId !== 'paid' && (
                            <span className="block font-mono text-[10px] text-stone-500 mt-1">
                              {order.paymentId}
                            </span>
                          )}
                        </td>
                        <td className="p-3 font-bold text-[#17233B] whitespace-nowrap">
                          ₹{(order.total || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className="px-2.5 py-1 rounded-full bg-[#17233B]/5 text-[#17233B] text-[11px] font-semibold">
                            {order.status || 'Pending'}
                          </span>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          {order.shipment ? (
                            <div className="space-y-1">
                              <p className="text-stone-700 font-semibold">{order.shipment.courier}</p>
                              <p className="font-mono text-[11px] text-stone-600">
                                {order.shipment.awb || 'Pending AWB'} · {order.shipment.stage}
                              </p>
                              <div className="flex items-center gap-2">
                                {order.shipment.trackingUrl && (
                                  <a
                                    href={order.shipment.trackingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-semibold text-[#176B68] hover:underline"
                                  >
                                    Track ↗
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCourierInput(order.shipment?.courier || 'Shadowfax')
                                    setAwbInput(order.shipment?.awb || '')
                                    setSelectedOrder(order)
                                  }}
                                  className="text-[11px] font-semibold text-stone-500 hover:text-[#17233B] underline cursor-pointer"
                                >
                                  Edit AWB
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setAwbInput('')
                                setSelectedOrder(order)
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#17233B] text-[#F3E5C8] text-[11px] font-semibold cursor-pointer"
                            >
                              + Add AWB
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Orders & Dispatch Tab */}
        {tab === 'orders' && (
          <div className="space-y-4">
            {orders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-sm text-stone-500">
                No local orders recorded yet. Orders placed via `/checkout` appear here automatically.
              </div>
            ) : (() => {
              const filtered = visibleOrders.filter((order) => {
                if (kpiFilter === 'pending') return !order.status || order.status === 'Pending' || order.status === 'Confirmed'
                if (kpiFilter === 'paid') return Boolean(order.paymentId)
                if (kpiFilter === 'cancelled') return order.status === 'Cancelled'
                if (kpiFilter === 'revenue' || kpiFilter === 'aov') return order.status !== 'Cancelled'
                return true
              })
              const totalPages = Math.max(1, Math.ceil(filtered.length / ORDERS_PER_PAGE))
              const safePage = Math.min(ordersPage, totalPages)
              const paginated = filtered.slice((safePage - 1) * ORDERS_PER_PAGE, safePage * ORDERS_PER_PAGE)
              return (
                <>
                  {paginated.map((order) => (
                <div key={order.orderId} className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3">
                    <div>
                      <span className="font-mono text-xs font-bold text-[#17233B]">#{order.orderId}</span>
                      <span className="mx-2 text-stone-300">·</span>
                      <span className="text-xs text-stone-500">
                        {new Date(order.createdAt).toLocaleString('en-IN')}
                      </span>
                      <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800">
                        {order.paymentId ? 'Paid (Razorpay)' : order.paymentMethod || 'Pending'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-[#17233B]">
                        ₹{(order.total || 0).toLocaleString('en-IN')}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-[#17233B]/5 text-[#17233B] text-xs font-semibold">
                        {order.status || 'Pending'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-[#17233B]">{order.customer?.fullName}</p>
                      <p className="text-stone-600">{order.customer?.phone} · {order.customer?.email}</p>
                      <p className="text-stone-500 mt-1">
                        {order.customer?.address}, {order.customer?.city}, {order.customer?.state} {order.customer?.pincode}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#17233B] mb-1">Items</p>
                      {order.items?.map((item, idx) => (
                        <p key={idx} className="text-stone-600">
                          {item.quantity} × {item.name} {item.sizeLabel ? `(${item.sizeLabel})` : ''}
                        </p>
                      ))}
                    </div>
                    <div>
                      <p className="font-semibold text-[#17233B] mb-1">Shipment &amp; Tracking</p>
                      {order.shipment ? (
                        <div className="space-y-1.5">
                          <p className="text-stone-700">
                            {order.shipment.courier} · <span className="font-mono font-semibold">{order.shipment.awb || 'Pending AWB'}</span>
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-emerald-700 font-semibold">Stage: {order.shipment.stage}</p>
                            {order.shipment.trackingUrl && (
                              <a
                                href={order.shipment.trackingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-semibold text-[#176B68] hover:underline"
                              >
                                Track ↗
                              </a>
                            )}
                            {order.shipment.courier.toLowerCase().includes('shadowfax') && order.shipment.awb && (
                              <button
                                type="button"
                                onClick={() => syncShadowfaxLive(order)}
                                className="text-[11px] font-semibold text-[#17233B] hover:text-[#176B68] underline cursor-pointer"
                              >
                                Sync Live
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCourierInput(order.shipment?.courier || 'Shadowfax')
                                setAwbInput(order.shipment?.awb || '')
                                setSelectedOrder(order)
                              }}
                              className="text-[11px] font-semibold text-stone-500 hover:text-[#17233B] underline cursor-pointer"
                            >
                              Edit AWB
                            </button>
                          </div>
                          <select
                            value={order.shipment.stage}
                            onChange={(e) => updateTrackingStage(order.orderId, e.target.value as TrackingStage)}
                            className="mt-0.5 px-2 py-1 rounded-lg border border-stone-300 text-xs bg-white"
                          >
                            {['Booked', 'Picked Up', 'In Transit', 'Out for Delivery', 'Delivered', 'Failed', 'Returned'].map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAwbInput('')
                            setSelectedOrder(order)
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#17233B] text-[#F3E5C8] text-xs font-semibold cursor-pointer"
                        >
                          + Create Shipment / AWB
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100">
                    {(['Confirmed', 'Packed', 'Dispatched', 'Delivered', 'Cancelled'] as OrderStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateOrderStatus(order.orderId, st)}
                        className="px-2.5 py-1 rounded-lg border border-stone-200 hover:bg-stone-50 text-[11px] font-semibold text-stone-700 cursor-pointer"
                      >
                        Mark {st}
                      </button>
                    ))}
                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={() => handlePrintLabel(order)}
                        title="Print Shipping Label"
                        aria-label="Print Shipping Label"
                        className="p-2 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 transition-colors cursor-pointer"
                      >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="6 9 6 2 18 2 18 9" />
                          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                          <rect x="6" y="14" width="12" height="8" />
                        </svg>
                      </button>
                      {order.customer?.phone && (
                        <a
                          href={`https://wa.me/91${order.customer.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                            `Hi ${order.customer.fullName}, your NutyTales order #${order.orderId} is ${order.status || 'Confirmed'}${order.shipment ? ` (AWB: ${order.shipment.awb} via ${order.shipment.courier})` : ''}.`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Notify on WhatsApp"
                          aria-label="Notify on WhatsApp"
                          className="p-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition-colors"
                        >
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                          </svg>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
                  ))}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between bg-white rounded-2xl border border-stone-200 px-4 py-3 text-xs">
                      <span className="text-stone-500">
                        Page <strong className="text-[#17233B]">{safePage}</strong> of <strong className="text-[#17233B]">{totalPages}</strong> ({filtered.length} orders)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => {
                            setOrdersPage((p) => Math.max(1, p - 1))
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }}
                          className="px-3 py-1.5 rounded-lg border border-stone-200 font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
                        >
                          ← Previous
                        </button>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => {
                            setOrdersPage((p) => Math.min(totalPages, p + 1))
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }}
                          className="px-3 py-1.5 rounded-lg border border-stone-200 font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
                        >
                          Next →
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )
            })()}
          </div>
        )}

        {/* Courier Partners Tab */}
        {tab === 'couriers' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
              <h2 className="font-serif text-lg font-bold text-[#17233B]">Active Courier Partners</h2>
              <p className="text-xs text-stone-500">
                Shadowfax real-time tracking is wired (v4 Track API + webhook at <code>/api/webhooks/shadowfax</code>). Add <code>SHADOWFAX_API_TOKEN</code> and <code>SHADOWFAX_WEBHOOK_SECRET</code> in Cloudflare Secrets to activate live scan sync.
              </p>
              <div className="space-y-2">
                {couriers.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl border border-stone-200 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-[#17233B]">{c.name}</p>
                      <p className="text-stone-500">{c.service}</p>
                    </div>
                    <span className="text-[11px] font-mono text-stone-400">Manual / API Ready</span>
                  </div>
                ))}
              </div>
            </div>

            <form onSubmit={addCourier} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
              <h2 className="font-serif text-lg font-bold text-[#17233B]">Add Courier Partner</h2>
              <input
                type="text"
                placeholder="Courier Name (e.g. XpressBees)"
                value={newCourierName}
                onChange={(e) => setNewCourierName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
              />
              <input
                type="text"
                placeholder="Service Type (e.g. Surface / Air)"
                value={newCourierService}
                onChange={(e) => setNewCourierService(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
              />
              <input
                type="text"
                placeholder="Tracking URL Template ({AWB})"
                value={newCourierUrl}
                onChange={(e) => setNewCourierUrl(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#17233B] text-[#F3E5C8] text-xs font-semibold uppercase tracking-wider"
              >
                Save Courier Partner
              </button>
            </form>
          </div>
        )}

        {/* Customers Tab */}
        {tab === 'customers' && (
          <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase">
                <tr>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Contact</th>
                  <th className="p-3">Address</th>
                  <th className="p-3">Orders</th>
                  <th className="p-3">Total Spent</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c, idx) => (
                  <tr key={idx} className="border-b border-stone-100">
                    <td className="p-3 font-semibold text-[#17233B]">{c.name}</td>
                    <td className="p-3 text-stone-600">{c.phone}<br />{c.email}</td>
                    <td className="p-3 text-stone-500">{c.address}</td>
                    <td className="p-3 font-semibold">{c.orders}</td>
                    <td className="p-3 font-bold text-[#17233B]">₹{c.spent.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Returns & RTO Tab */}
        {tab === 'returns' && (
          <div className="space-y-3">
            {orders.map((o) => (
              <div key={o.orderId} className="bg-white rounded-xl border border-stone-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-[#17233B]">#{o.orderId} · {o.customer?.fullName}</p>
                  <p className="text-stone-500">Status: {o.status || 'Pending'} · RTO: {o.rtoStatus || 'None'}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['Return Requested', 'RTO Initiated', 'Refunded'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => updateRtoStatus(o.orderId, r)}
                      className="px-3 py-1.5 rounded-lg border border-stone-300 hover:bg-stone-50 font-semibold"
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Audit Logs Tab */}
        {tab === 'audit' && (
          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2 text-xs">
            {auditLogs.length === 0 ? (
              <p className="text-stone-500">No admin actions logged yet.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="flex items-center justify-between border-b border-stone-100 pb-2">
                  <span>
                    <strong className="text-[#17233B]">{log.actor}</strong> — {log.action}{' '}
                    {log.orderId ? `(#${log.orderId})` : ''}
                  </span>
                  <span className="text-stone-400">{new Date(log.at).toLocaleString('en-IN')}</span>
                </div>
              ))
            )}
          </div>
        )}

        {/* Create Manual Order Modal */}
        {showManualOrder && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 max-h-[90vh] overflow-y-auto">
              <h3 className="font-serif text-lg font-bold text-[#17233B]">Create Manual Order</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  type="text"
                  placeholder="Customer Name *"
                  value={manualForm.fullName}
                  onChange={(e) => setManualForm({ ...manualForm, fullName: e.target.value })}
                  className="col-span-2 px-3 py-2 rounded-xl border border-stone-300"
                />
                <input
                  type="text"
                  placeholder="Phone *"
                  value={manualForm.phone}
                  onChange={(e) => setManualForm({ ...manualForm, phone: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300"
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={manualForm.email}
                  onChange={(e) => setManualForm({ ...manualForm, email: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300"
                />
                <input
                  type="text"
                  placeholder="Address *"
                  value={manualForm.address}
                  onChange={(e) => setManualForm({ ...manualForm, address: e.target.value })}
                  className="col-span-2 px-3 py-2 rounded-xl border border-stone-300"
                />
                <input
                  type="text"
                  placeholder="City"
                  value={manualForm.city}
                  onChange={(e) => setManualForm({ ...manualForm, city: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300"
                />
                <input
                  type="text"
                  placeholder="PIN Code"
                  value={manualForm.pincode}
                  onChange={(e) => setManualForm({ ...manualForm, pincode: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-stone-300"
                />
                <input
                  type="text"
                  placeholder="Item Name *"
                  value={manualForm.itemName}
                  onChange={(e) => setManualForm({ ...manualForm, itemName: e.target.value })}
                  className="col-span-2 px-3 py-2 rounded-xl border border-stone-300"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Qty"
                  value={manualForm.qty}
                  onChange={(e) => setManualForm({ ...manualForm, qty: Number(e.target.value) || 1 })}
                  className="px-3 py-2 rounded-xl border border-stone-300"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Total ₹ *"
                  value={manualForm.total || ''}
                  onChange={(e) => setManualForm({ ...manualForm, total: Number(e.target.value) || 0 })}
                  className="px-3 py-2 rounded-xl border border-stone-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowManualOrder(false)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!manualForm.fullName.trim() || !manualForm.phone.trim() || !manualForm.itemName.trim() || manualForm.total <= 0) return
                    const newOrderId = `NT-MAN-${Date.now().toString().slice(-6)}`
                    const newOrder: AdminOrder = {
                      orderId: newOrderId,
                      createdAt: new Date().toISOString(),
                      total: manualForm.total,
                      paymentMethod: manualForm.paymentMethod,
                      status: 'Confirmed',
                      customer: {
                        fullName: manualForm.fullName.trim(),
                        phone: manualForm.phone.trim(),
                        email: manualForm.email.trim(),
                        address: manualForm.address.trim(),
                        city: manualForm.city.trim(),
                        state: manualForm.state.trim(),
                        pincode: manualForm.pincode.trim(),
                      },
                      items: [{ name: manualForm.itemName.trim(), quantity: manualForm.qty }],
                    }
                    const next = [newOrder, ...orders]
                    setOrders(next)
                    localStorage.setItem('nutytales_orders', JSON.stringify(next))
                    await fetch('/api/orders', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(newOrder),
                    }).catch(() => {})
                    // manual order saved
                    setShowManualOrder(false)
                  }}
                  className="px-4 py-2 rounded-xl bg-[#176B68] text-white text-xs font-semibold cursor-pointer"
                >
                  Save Order
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Create Shipment Modal */}
        {selectedOrder && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4">
              <h3 className="font-serif text-lg font-bold text-[#17233B]">
                Dispatch Order #{selectedOrder.orderId}
              </h3>
              {selectedOrder.items && selectedOrder.items.length > 0 && (
                <div className="space-y-1.5 border border-stone-200 rounded-xl p-3 bg-stone-50">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    Select Items for This Batch / Separate Invoice
                  </p>
                  {selectedOrder.items.map((it, idx) => {
                    const key = `${it.name}-${idx}`
                    const checked = selectedDispatchItems.includes(key)
                    return (
                      <label key={key} className="flex items-center gap-2 text-xs text-[#17233B] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedDispatchItems((prev) => [...prev, key])
                            } else {
                              setSelectedDispatchItems((prev) => prev.filter((k) => k !== key))
                            }
                          }}
                        />
                        <span>{it.quantity} × {it.name}</span>
                      </label>
                    )
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      const chosen = selectedOrder.items.filter((it, idx) =>
                        selectedDispatchItems.includes(`${it.name}-${idx}`)
                      )
                      handlePrintLabel({
                        ...selectedOrder,
                        items: chosen.length > 0 ? chosen : selectedOrder.items,
                      })
                    }}
                    className="mt-2 px-3 py-1.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-100 text-[11px] font-semibold text-[#17233B] cursor-pointer"
                  >
                    Print Separate Batch Invoice
                  </button>
                </div>
              )}
              <select
                value={courierInput}
                onChange={(e) => setCourierInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
              >
                {couriers.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Enter AWB / Tracking Number"
                value={awbInput}
                onChange={(e) => setAwbInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => assignShipment(selectedOrder.orderId)}
                  className="px-4 py-2 rounded-xl bg-[#17233B] text-[#F3E5C8] text-xs font-semibold"
                >
                  Save Shipment
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      {/* Single-Order Printable Shipping Label (visible only during Print Label) */}
      {printLabelOrder && (
        <div id="printable-shipping-label" className="hidden print:block bg-white text-black p-5 border-2 border-black text-xs space-y-3">
          <div className="flex items-center justify-between border-b border-black pb-2">
            <div>
              <p className="font-bold text-base">NUTY TALES FOODS &amp; CRAFTS</p>
              <p className="text-[10px]">FSSAI Lic: 22724441000048 · Noida HQ (201304)</p>
            </div>
            <span className="font-mono font-bold text-xs border border-black px-2 py-0.5">
              {printLabelOrder.paymentMethod === 'COD'
                ? 'COD'
                : printLabelOrder.status === 'Confirmed' ||
                    printLabelOrder.status === 'Packed' ||
                    printLabelOrder.status === 'Dispatched' ||
                    printLabelOrder.status === 'Delivered' ||
                    Boolean(printLabelOrder.paymentId)
                  ? 'PREPAID · PAID'
                  : (printLabelOrder.status || 'PENDING').toUpperCase()}
            </span>
          </div>
          <div className="space-y-1">
            <p className="text-[10px] uppercase font-bold text-stone-600">Ship To:</p>
            <p className="font-bold text-sm">{printLabelOrder.customer?.fullName}</p>
            <p>{printLabelOrder.customer?.address || printLabelOrder.customer?.city || ''}</p>
            <p className="font-mono">Ph: {printLabelOrder.customer?.phone}</p>
          </div>
          <div className="border-t border-black pt-2 flex items-center justify-between">
            <span className="font-mono font-bold">#{printLabelOrder.orderId}</span>
            <span className="font-bold">Total: ₹{printLabelOrder.total}</span>
          </div>
          {printLabelOrder.shipment?.awb && (
            <div className="text-[11px] font-mono border-t border-black/30 pt-1.5">
              Courier: {printLabelOrder.shipment.courier} · AWB: {printLabelOrder.shipment.awb}
            </div>
          )}
        </div>
      )}
    </main>
  )
}
