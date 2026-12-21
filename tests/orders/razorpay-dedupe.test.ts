import { describe, it, expect, vi } from 'vitest'
import {
  deduplicateAdminOrders,
  reconcileVerifiedRazorpayPayment,
} from '@/lib/orders/razorpay-sync'

describe('deduplicateAdminOrders', () => {
  it('merges an orphan webhook #order_... row into its matching #NT-ORD-... row', () => {
    const rows: Array<{
      id: string
      orderId: string
      paymentId?: string
      razorpayOrderId?: string
      createdAt: string
      total: number
      status: string
      paymentMethod: string
      customer: {
        fullName: string
        phone: string
        email: string
        address: string
        city: string
        pincode: string
      }
      items: Array<{ name: string; quantity: number; sizeLabel?: string }>
    }> = [
      {
        id: 'uuid-webhook',
        orderId: 'order_UEb84ugTpc0ve6',
        paymentId: 'pay_test123',
        createdAt: '2026-12-21T06:29:05.000Z',
        total: 6012,
        status: 'Confirmed',
        paymentMethod: 'razorpay_online',
        customer: {
          fullName: 'Mahipat Singh',
          phone: '+917384507990',
          email: 'katymaku@gmail.com',
          address: '',
          city: '',
          pincode: '',
        },
        items: [],
      },
      {
        id: 'uuid-checkout',
        orderId: 'NT-ORD-2026-504592',
        paymentId: undefined,
        createdAt: '2026-12-21T06:28:34.000Z',
        total: 6012,
        status: 'Pending',
        paymentMethod: 'upi',
        customer: {
          fullName: 'Mahipat Singh',
          phone: '+917384507990',
          email: 'katymaku@gmail.com',
          address: '5 Jacob Road, behind main Barwara house',
          city: 'Jaipur',
          pincode: '302006',
        },
        items: [
          { name: 'Iranian Ruby Wild Barberries (Pofaki Zereshk)', quantity: 1, sizeLabel: '500g' },
          { name: 'W240 Premium Cashews', quantity: 1, sizeLabel: '1 kg' },
        ],
      },
    ]

    const result = deduplicateAdminOrders(rows)
    expect(result).toHaveLength(1)
    expect(result[0].orderId).toBe('NT-ORD-2026-504592')
    expect(result[0].paymentId).toBe('pay_test123')
    expect(result[0].razorpayOrderId).toBe('order_UEb84ugTpc0ve6')
    expect(result[0].status).toBe('Confirmed')
    expect(result[0].customer.city).toBe('Jaipur')
    expect(result[0].items).toHaveLength(2)
  })

  it('keeps distinct orders from the same customer when totals differ', () => {
    const rows = [
      {
        orderId: 'NT-ORD-2026-100001',
        createdAt: '2026-12-21T06:00:00.000Z',
        total: 1200,
        status: 'Confirmed',
        paymentId: 'pay_1',
        customer: { email: 'a@b.com', phone: '9876543210', address: 'Addr 1' },
        items: [{ name: 'Almonds', quantity: 1 }],
      },
      {
        orderId: 'NT-ORD-2026-100002',
        createdAt: '2026-12-21T06:05:00.000Z',
        total: 2400,
        status: 'Pending',
        customer: { email: 'a@b.com', phone: '9876543210', address: 'Addr 1' },
        items: [{ name: 'Dates', quantity: 2 }],
      },
    ]

    const result = deduplicateAdminOrders(rows)
    expect(result).toHaveLength(2)
  })
})

describe('reconcileVerifiedRazorpayPayment', () => {
  it('updates the existing NT-ORD-... row instead of inserting a duplicate order_... row', async () => {
    const updatedPayloads: Array<{ table: string; values: any }> = []
    const insertedPayloads: Array<{ table: string; values: any }> = []

    const existingOrder = {
      id: 'uuid-504592',
      order_number: 'NT-ORD-2026-504592',
      user_id: null,
      customer_name: 'Mahipat Singh',
      customer_email: 'katymaku@gmail.com',
      customer_phone: '+917384507990',
      shipping_address: {
        fullName: 'Mahipat Singh',
        address: '5 Jacob Road',
        city: 'Jaipur',
        state: 'Rajasthan',
        pincode: '302006',
      },
      total_amount: 6012,
      payment_status: 'pending',
      order_status: 'pending',
      razorpay_order_id: null,
      razorpay_payment_id: null,
      confirmed_at: null,
    }

    const fakeSupabase = {
      from: vi.fn((table: string) => {
        const state: { eqCol?: string; eqVal?: string } = {}
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn((col: string, val: string) => {
            state.eqCol = col
            state.eqVal = val
            return chain
          }),
          ilike: vi.fn(() => chain),
          limit: vi.fn(() => {
            if (table === 'store_order_items') {
              return Promise.resolve({ data: [{ id: 'item-1' }] })
            }
            if (table === 'order_tracking_events' || table === 'leads') {
              return Promise.resolve({ data: [] })
            }
            return Promise.resolve({ data: [] })
          }),
          maybeSingle: vi.fn(() => {
            if (table === 'store_orders' && state.eqCol === 'order_number' && state.eqVal === 'NT-ORD-2026-504592') {
              return Promise.resolve({ data: existingOrder })
            }
            return Promise.resolve({ data: null })
          }),
          update: vi.fn((values: any) => {
            updatedPayloads.push({ table, values })
            return { eq: vi.fn(() => Promise.resolve({ error: null })) }
          }),
          insert: vi.fn((values: any) => {
            insertedPayloads.push({ table, values })
            return Promise.resolve({ error: null })
          }),
        }
        return chain
      }),
    } as any

    const res = await reconcileVerifiedRazorpayPayment(fakeSupabase, {
      razorpayOrderId: 'order_UEb84ugTpc0ve6',
      razorpayPaymentId: 'pay_UEb99xyz',
      internalOrderId: 'NT-ORD-2026-504592',
      amountInr: 6012,
      source: 'razorpay_webhook',
      event: 'payment.captured',
    })

    expect(res).toEqual({
      orderId: 'uuid-504592',
      orderNumber: 'NT-ORD-2026-504592',
      created: false,
      alreadyPaid: false,
    })

    // Must NOT insert into store_orders
    expect(insertedPayloads.filter((p) => p.table === 'store_orders')).toHaveLength(0)

    // Must update the existing store_orders row to paid + confirmed + link both Razorpay IDs
    const storeOrderUpdate = updatedPayloads.find((p) => p.table === 'store_orders')
    expect(storeOrderUpdate?.values.payment_status).toBe('paid')
    expect(storeOrderUpdate?.values.order_status).toBe('confirmed')
    expect(storeOrderUpdate?.values.razorpay_order_id).toBe('order_UEb84ugTpc0ve6')
    expect(storeOrderUpdate?.values.razorpay_payment_id).toBe('pay_UEb99xyz')
  })
})
