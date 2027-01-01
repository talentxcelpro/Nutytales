// ─── Nuty Tales — Official Meta WhatsApp Webhook Endpoint ─────────────────────
// GET /api/whatsapp/webhook  -> Verification Challenge from Meta App Dashboard
// POST /api/whatsapp/webhook -> Real-Time Inbound Messages & Delivery Receipts
//
// Security: Enforces HMAC-SHA256 signature verification using META_APP_SECRET.
// Idempotency: Deduplicates event deliveries using whatsapp_webhook_events.
// Non-blocking: Responds HTTP 200 to Meta promptly to prevent retry storms.

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { getWhatsAppProvider } from '@/lib/whatsapp/provider'
import { WhatsAppDbService } from '@/lib/whatsapp/db'
import { WhatsAppConsentManager } from '@/lib/whatsapp/consent'
import { NutyTalesAiAssistant } from '@/lib/whatsapp/ai-assistant'
import { normalizePhoneNumber } from '@/lib/whatsapp/phone'
import {
  getWelcomeMessage,
  searchLiveCatalogue,
  getFeaturedCatalogue,
  getWhatsAppImageUrl,
  getOrCreateCart,
  saveCart,
  formatCartSummary,
  isValidIndianPincode,
  createWhatsAppOrderAndPaymentLink,
  lookupOrderForWhatsApp,
} from '@/lib/whatsapp/commerce-engine'
import { enqueueOpsJob, recordOpsIncident } from '@/lib/whatsapp/ops-controller'

function getConfiguredVerifyToken(): string {
  return (
    process.env.META_WHATSAPP_VERIFY_TOKEN?.trim() ||
    process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() ||
    'nutytales_meta_verify_2026'
  )
}

function timingSafeTokenMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

// ── GET: Webhook Verification ─────────────────────────────────────────────────
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const mode = searchParams.get('hub.mode')
    const token = searchParams.get('hub.verify_token')
    const challenge = searchParams.get('hub.challenge')

    const configuredToken = getConfiguredVerifyToken()

    if (mode === 'subscribe' && token && timingSafeTokenMatch(token.trim(), configuredToken)) {
      console.info('[Meta WhatsApp Webhook] Verification challenge successful.')
      return new Response(challenge || '', {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      })
    }

    console.warn('[Meta WhatsApp Webhook] Verification token mismatch or invalid mode.')
    return new Response('Forbidden', { status: 403 })
  } catch (err: any) {
    console.error('[Meta WhatsApp Webhook] Verification error:', err)
    return new Response('Internal Server Error', { status: 500 })
  }
}

// ── POST: Inbound Message & Delivery Event Handler ────────────────────────────
export async function POST(request: Request) {
  try {
    const rawBody = await request.text()
    const signature = request.headers.get('x-hub-signature-256')

    const provider = getWhatsAppProvider()

    // 1. Signature Verification
    // When META_APP_SECRET is configured, enforce strict HMAC-SHA256 verification
    if (process.env.META_APP_SECRET) {
      const isValid = provider.verifyWebhookSignature(rawBody, signature)
      if (!isValid) {
        console.warn('[Meta WhatsApp Webhook] Invalid webhook signature rejected.')
        return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
      }
    } else if (process.env.NODE_ENV === 'production') {
      await recordOpsIncident({
        brandId: 'nutytales',
        component: 'whatsapp_webhook',
        severity: 'CRITICAL',
        title: 'META_APP_SECRET is not configured in production',
      })
    }

    // 2. Safe JSON Parsing
    let payload: any
    try {
      payload = JSON.parse(rawBody)
      if (!payload || typeof payload !== 'object') {
        return NextResponse.json({ error: 'Malformed JSON payload' }, { status: 400 })
      }
    } catch {
      return NextResponse.json({ error: 'Malformed JSON payload' }, { status: 400 })
    }

    // 3. Object Type Verification (Filter non-WhatsApp events)
    if (payload.object && payload.object !== 'whatsapp_business_account') {
      console.info(`[Meta WhatsApp Webhook] Ignored unsupported object type: ${payload.object}`)
      return NextResponse.json({ status: 'ignored_unsupported_object' }, { status: 200 })
    }

    // 4. Parse Inbound Events via Active Provider Adapter
    const parsed = provider.parseWebhookPayload(payload)

    // 5. Process Status Callbacks (sent, delivered, read, failed)
    for (const status of parsed.statusCallbacks) {
      const dedupe = await WhatsAppDbService.recordWebhookEvent(
        `status_${status.messageId}_${status.status}`,
        provider.providerType,
        'message_status',
        status
      )

      if (!dedupe.isDuplicate) {
        await WhatsAppDbService.updateMessageDeliveryStatus(
          status.messageId,
          status.status.toUpperCase() as any,
          status.errorCode ? { code: status.errorCode, message: status.errorMessage } : undefined
        )
      }
    }

    // 6. Process Inbound Messages
    for (const inbound of parsed.inboundMessages) {
      // Deduplicate using Meta message ID
      const dedupe = await WhatsAppDbService.recordWebhookEvent(
        `msg_${inbound.messageId}`,
        provider.providerType,
        'messages',
        inbound
      )

      if (dedupe.isDuplicate) {
        console.info(`[Meta WhatsApp Webhook] Duplicate inbound message skipped: ${inbound.messageId}`)
        continue
      }

      const normalized = normalizePhoneNumber(inbound.from)
      const phone = normalized.e164 || `+${inbound.from}`

      // A. Check for Opt-Out / Opt-In compliance keywords (STOP / START)
      const keywordCheck = await WhatsAppConsentManager.handleInboundKeyword({
        phoneNumber: phone,
        text: inbound.text || '',
        source: 'whatsapp_webhook',
      })

      if (keywordCheck.intercepted) {
        continue
      }

      // B. Upsert Contact & Conversation
      const contact = await WhatsAppDbService.upsertContact({
        phoneNumber: phone,
        name: inbound.contactName || 'Valued Customer',
        source: 'inbound_chat',
      })

      const conversation = await WhatsAppDbService.getOrCreateConversation(contact.id)

      const effectiveText =
        inbound.type === 'unsupported' || !inbound.text || inbound.text.includes('Unsupported Message Type')
          ? 'Hi, I saw your NutyTales ad and would like to know more!'
          : inbound.text

      // C. Persist Inbound Message to Ledger
      await WhatsAppDbService.recordMessage({
        conversationId: conversation.id,
        contactId: contact.id,
        direction: 'INBOUND',
        senderType: 'CUSTOMER',
        senderName: contact.name,
        messageType: inbound.type,
        body: inbound.text || '[Ad / Media Inquiry]',
        metaMessageId: inbound.messageId,
        mediaUrl: inbound.mediaUrl,
        mediaType: inbound.mimeType,
      })

      // D. Record AI Session Context & Check Escalation
      await NutyTalesAiAssistant.recordInboundContext({
        contactId: contact.id,
        conversationId: conversation.id,
        incomingText: effectiveText,
        customerPhone: phone,
        customerName: contact.name,
      })

      // E. Auto-reply gate: skip automated replies for courier/vendor/system senders
      const senderLabel = `${contact.name || ''} ${inbound.contactName || ''}`.toLowerCase()
      const textLowerForGuard = (inbound.text || '').toLowerCase()
      const isSystemOrCourier =
        /\b(shiprocket|shadowfax|delhivery|bluedart|blue dart|dtdc|ekart|xpressbees|razorpay|cashfree|meta|whatsapp business|daak go)\b/.test(
          senderLabel
        ) ||
        /\b(your otp|verification code|shipment|waybill|manifest|pickup scheduled)\b/.test(
          textLowerForGuard
        )

      const isAutoReplyEnabled = process.env.WHATSAPP_AUTO_REPLY_ENABLED === 'true'

      if (
        isAutoReplyEnabled &&
        !isSystemOrCourier &&
        conversation.status !== 'HUMAN_TAKEOVER' &&
        conversation.status !== 'ARCHIVED'
      ) {
        try {
          const rawText = (inbound.text || '').trim()
          const lowerText = rawText.toLowerCase()
          const replyId = inbound.interactiveReply?.id || ''
          const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://nutytales.com'
          const cart = await getOrCreateCart(phone, 'nutytales')

          let replyText = ''
          let sendRes: { success: boolean; messageId: string; error?: string } = { success: false, messageId: '' }

          // ── Command Guard helper: commands are NEVER saved as customer name/address ──
          const isReservedCommand = /^(1|2|3|add|confirm|yes|y|ok|ha|haan|shop|checkout|more|pic|photo|photos|agent|human|clear|cancel|hi|hello|hey|namaste|start|menu|track)$/i.test(rawText)
          const medjoolPhotoUrl = `${baseUrl}/images/medjool-dates-bowl.jpg`
          const medjoolStep1Caption =
            'Royal Medjool Khajoor 👇\n' +
            '1) Normal 1kg — ₹1,499 (FREE Delivery)\n' +
            '2) XL Jumbo 1kg — ₹1,899 (FREE Delivery)\n' +
            'Reply 1 or 2 to order. All 16 dates: https://nutytales.com/shop?category=dates'

          const buildStep2Caption = (label: string, price: number) => {
            if (cart.delivery_address && cart.pincode) {
              return (
                `✅ ${label} — ₹${price.toLocaleString('en-IN')}\n` +
                `Delivery: FREE / Total: ₹${price.toLocaleString('en-IN')}\n` +
                `${cart.delivery_address}, PIN ${cart.pincode} par bhejun? Reply YES\n` +
                `More chahiye? Reply MORE — walnuts, anjeer, kaju, makhana photos+prices dikhata hoon.`
              )
            }
            return (
              `✅ ${label} — ₹${price.toLocaleString('en-IN')}\n` +
              `Delivery: FREE / Total: ₹${price.toLocaleString('en-IN')}\n\n` +
              `Order ke liye reply karein:\n` +
              `Full Name:\n` +
              `Full Address + PIN:\n` +
              `Additional Phone (agar hai):\n\n` +
              `More chahiye? Reply MORE — walnuts, anjeer, kaju, makhana photos+prices dikhata hoon.`
            )
          }

          
          // ── 0. Native WhatsApp Catalog Cart ("View received cart" → msg.type === 'order') ──
          if (inbound.type === 'order' && inbound.orderItems && inbound.orderItems.length > 0) {
            const { PRODUCTS } = await import('@/lib/products-data')
            cart.items = inbound.orderItems.map((oi) => {
              const retailerId = oi.product_retailer_id || ''
              // Match NT-<productId>-<sizeG>g format from Google Merchant feed
              const matched = PRODUCTS.find((p) => retailerId.startsWith(`NT-${p.id}`))
              const sizeMatch = retailerId.match(/-(\d+)g$/i)
              const sizeG = sizeMatch ? Number(sizeMatch[1]) : undefined
              const variant = matched?.variants?.find((v) => v.sizeG === sizeG) || matched?.variants?.[0]
              return {
                productId: matched?.id || retailerId,
                slug: matched?.slug || 'product',
                name: matched?.name || retailerId,
                variantLabel: variant?.label || (sizeG ? `${sizeG}g` : 'Standard'),
                unitPrice: oi.item_price || variant?.retailPrice || matched?.retailPrice || 0,
                quantity: Math.max(1, oi.quantity || 1),
              }
            })
            cart.checkout_step = 'browsing'
            try {
              await saveCart(cart)
            } catch (err) {
              console.error('[WhatsApp Order] saveCart error:', err)
            }
            replyText = `${formatCartSummary(cart)}\n\n📱 Phone auto-detected: *${phone}*\n\nTap *Pay Now* or *Checkout Now* to add your delivery address and complete your order right here!`
            sendRes = await provider.sendInteractiveMessage({
              to: phone,
              bodyText: replyText,
              buttons: [
                { id: 'cart_checkout', title: 'Checkout Now' },
                { id: 'checkout_pay', title: 'Pay Now (UPI/Card)' },
                { id: 'cart_clear', title: 'Clear Cart' },
              ],
            })
          // ── 0.5. Human Handover (stops bot for this chat immediately) ──
          } else if (/\b(agent|human|representative|talk to human|speak to human|customer care)\b/.test(lowerText)) {
            await WhatsAppDbService.updateConversationStatus(
              conversation.id,
              'HUMAN_TAKEOVER',
              undefined,
              `Customer requested human handover: "${rawText}"`
            )
            replyText =
              'I am connecting you to our NutyTales team right away. They will assist you personally on this chat.'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.6. STEP 3 fast-path: "YES + Name, Address, PIN" OR "Full Name: / Full Address + PIN:" ──
          } else if (
            (/\b([1-9][0-9]{5})\b/.test(rawText) &&
              (/^\s*(yes|confirm|ha|haan|ok)\b/i.test(rawText) ||
                /full\s*name|address\s*\+?\s*pin/i.test(rawText)))
          ) {
            const pinMatch = rawText.match(/\b([1-9][0-9]{5})\b/)!
            const nameLabel = rawText.match(/full\s*name\s*:\s*(.+)/i)?.[1]?.trim()
            const addrLabel = rawText.match(/full\s*address(?:\s*\+?\s*pin)?\s*:\s*(.+)/i)?.[1]?.trim()
            const altPhoneLabel = rawText.match(/additional\s*phone[^:]*:\s*([+0-9][0-9\s-]{6,})/i)?.[1]?.trim()
            const cleaned = rawText.replace(/^\s*(yes|confirm|ha|haan|ok)[,\s:-]*/i, '').trim()
            const parts = cleaned.split(/,|\n/).map((x) => x.trim()).filter(Boolean)
            if (!cart.items.length) {
              cart.items = [
                {
                  productId: 'dat-001',
                  slug: 'medjool-dates-premium',
                  name: 'Royal Medjool Dates (Normal)',
                  variantLabel: '1 kg',
                  unitPrice: 1499,
                  quantity: 1,
                },
              ]
            }
            if (nameLabel && addrLabel) {
              cart.customer_name = nameLabel
              cart.delivery_address = altPhoneLabel ? `${addrLabel} (Alt: ${altPhoneLabel})` : addrLabel
            } else if (parts.length >= 2) {
              cart.customer_name = parts[0]
              cart.delivery_address = parts.slice(1).join(', ')
            } else {
              cart.customer_name = cart.customer_name || contact.name || 'Customer'
              cart.delivery_address = cleaned
            }
            cart.pincode = pinMatch[1]
            const orderRes = await createWhatsAppOrderAndPaymentLink(cart)
            if (orderRes.success && orderRes.paymentUrl) {
              const firstItem = cart.items[0]
              replyText =
                `Order confirmed ✅ ${firstItem.name} ${firstItem.variantLabel} ₹${Number(orderRes.total).toLocaleString('en-IN')}\n` +
                `Pay yahan 👉 ${orderRes.paymentUrl}\n` +
                `Payment ke baad confirmation + tracking yahi milega.`
              cart.last_order_id = orderRes.orderNumber
              cart.checkout_step = 'browsing'
              cart.items = []
              await saveCart(cart)
            } else {
              cart.checkout_step = 'confirm_summary'
              await saveCart(cart)
              replyText = `Payment link retry needed (${orderRes.error || 'temporary issue'}). Reply YES to get a fresh Razorpay link.`
            }
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.7. STEP 3 prefilled: plain "YES" when address & PIN already saved ──
          } else if (
            /^\s*(yes|confirm|ha|haan)\s*$/i.test(rawText) &&
            cart.delivery_address &&
            cart.pincode &&
            cart.items.length > 0
          ) {
            const orderRes = await createWhatsAppOrderAndPaymentLink(cart)
            if (orderRes.success && orderRes.paymentUrl) {
              const firstItem = cart.items[0]
              replyText =
                `Order confirmed ✅ ${firstItem.name} ${firstItem.variantLabel} ₹${Number(orderRes.total).toLocaleString('en-IN')}\n` +
                `Pay yahan 👉 ${orderRes.paymentUrl}\n` +
                `Payment ke baad confirmation + tracking yahi milega.`
              cart.last_order_id = orderRes.orderNumber
              cart.checkout_step = 'browsing'
              cart.items = []
              await saveCart(cart)
            } else {
              replyText = `Payment link retry needed (${orderRes.error || 'temporary issue'}). Reply YES to get a fresh Razorpay link.`
            }
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 1. STEP 1 — Product-First Photo Card (ONE message only; clears stale non-Medjool cart!) ──
          } else if (
            /^(hi|hello|hey|namaste|start|menu|pic|photo|photos|dates?|khajoor|medjool)$/i.test(rawText) ||
            (/\b(medjool|khajoor|dates?)\b/.test(lowerText) &&
              /\b(price|rate|cost|kitna|bhaav|kin na|pic|photo|photos|details|info|available|what)\b/.test(lowerText)) ||
            (/\b(can'?t|cannot|not|no|don'?t|do not|small|home|family|daily|personal)\b.{0,25}\bbulk\b|\b(1|2|1-2|1,2)\s*(kg|kilo|kilos)\b/.test(lowerText) &&
              !(/\b(1[0-9]|[2-9][0-9]|\d{3,})\s*kg\b/.test(lowerText)))
          ) {
            // Clear stale non-Medjool cart (fixes Kids Daily Nutrition Pack bug!)
            if (cart.items.some((i) => !i.slug.includes('medjool'))) {
              cart.items = []
            }
            cart.checkout_step = 'browsing'
            await saveCart(cart)
            replyText = medjoolStep1Caption
            sendRes = await provider.sendImageMessage({
              to: phone,
              imageUrl: medjoolPhotoUrl,
              caption: medjoolStep1Caption,
            })

          // ── 1b. STEP 2 — Numeric 1/2 or ADD Normal/XL (ONE photo message, cart visible!) ──
          } else if (
            lowerText === '1' ||
            /\badd\s+normal\b/i.test(rawText)
          ) {
            cart.items = [
              {
                productId: 'dat-001',
                slug: 'medjool-dates-premium',
                name: 'Royal Medjool Dates (Normal)',
                variantLabel: '1 kg',
                unitPrice: 1499,
                quantity: 1,
              },
            ]
            cart.checkout_step = 'browsing'
            await saveCart(cart)
            replyText = buildStep2Caption('Royal Medjool Normal 1kg', 1499)
            sendRes = await provider.sendImageMessage({
              to: phone,
              imageUrl: medjoolPhotoUrl,
              caption: replyText,
            })
          } else if (
            lowerText === '2' ||
            /\badd\s+(xl|jumbo)\b/i.test(rawText)
          ) {
            cart.items = [
              {
                productId: 'dat-001-xl',
                slug: 'royal-medjool-dates-xl-jumbo',
                name: 'Royal Medjool Dates (XL Jumbo)',
                variantLabel: '1 kg',
                unitPrice: 1899,
                quantity: 1,
              },
            ]
            cart.checkout_step = 'browsing'
            await saveCart(cart)
            replyText = buildStep2Caption('Royal Medjool XL Jumbo 1kg', 1899)
            sendRes = await provider.sendImageMessage({
              to: phone,
              imageUrl: medjoolPhotoUrl,
              caption: replyText,
            })
          } else if (lowerText === '3') {
            replyText = 'All 16 NutyTales dates with photos & prices: https://nutytales.com/shop?category=dates'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 1c. MORE (upsell without breaking cart or checkout!) ──
          } else if (/^more$/i.test(rawText)) {
            const extras = ['walnut', 'anjeer', 'cashew', 'makhana']
              .map((kw) => searchLiveCatalogue(kw, undefined, 1)[0])
              .filter(Boolean)
            for (const p of extras) {
              const price = p.variants?.[0]?.retailPrice ?? p.retailPrice
              const imgUrl = getWhatsAppImageUrl(p, baseUrl)
              const caption = `*${p.name}* — ₹${price.toLocaleString('en-IN')}\nReply ADD ${p.name.split(' ')[0]}`
              sendRes = imgUrl
                ? await provider.sendImageMessage({ to: phone, imageUrl: imgUrl, caption })
                : await provider.sendTextMessage({ to: phone, text: caption })
            }
            replyText = 'Sent MORE products (cart kept intact).'

          // ── 1d. CONFIRM / YES without address yet -> Step 2 (NEVER save command as name!) ──
          } else if (/^(confirm|yes|ok|ha|haan|order)$/i.test(rawText) && cart.checkout_step === 'browsing') {
            if (!cart.items.length) {
              cart.items = [
                {
                  productId: 'dat-001',
                  slug: 'medjool-dates-premium',
                  name: 'Royal Medjool Dates (Normal)',
                  variantLabel: '1 kg',
                  unitPrice: 1499,
                  quantity: 1,
                },
              ]
            }
            cart.checkout_step = 'collect_address'
            await saveCart(cart)
            const firstItem = cart.items[0]
            replyText = buildStep2Caption(`${firstItem.name} ${firstItem.variantLabel}`, firstItem.unitPrice)
            sendRes = await provider.sendImageMessage({
              to: phone,
              imageUrl: medjoolPhotoUrl,
              caption: replyText,
            })

          // ── 1e. Prevent reserved command words ("Shop", "Checkout", etc.) from becoming customer_name ──
          } else if (isReservedCommand && (cart.checkout_step === 'collect_name' || cart.checkout_step === 'collect_address' || cart.checkout_step === 'collect_pincode')) {
            cart.checkout_step = 'browsing'
            await saveCart(cart)
            replyText = medjoolStep1Caption
            sendRes = await provider.sendImageMessage({
              to: phone,
              imageUrl: medjoolPhotoUrl,
              caption: medjoolStep1Caption,
            })

          // ── 2. Cancel / Clear Cart ──
          } else if (replyId === 'cart_clear' || /^(clear|cancel|empty cart)$/.test(lowerText)) {
            cart.items = []
            cart.checkout_step = 'browsing'
            await saveCart(cart)
            replyText = 'Your cart has been cleared. Tap *Shop Products* anytime to start again!'
            sendRes = await provider.sendInteractiveMessage({
              to: phone,
              bodyText: replyText,
              buttons: [
                { id: 'menu_shop', title: 'Shop Products' },
                { id: 'menu_track', title: 'Track My Order' },
              ],
            })
          // ── 3. View Cart ──
          } else if (replyId === 'cart_view' || /^(cart|my cart|basket|view cart)$/.test(lowerText)) {
            replyText = formatCartSummary(cart)
            sendRes = cart.items.length
              ? await provider.sendInteractiveMessage({
                  to: phone,
                  bodyText: replyText,
                  buttons: [
                    { id: 'cart_checkout', title: 'Checkout Now' },
                    { id: 'menu_shop', title: 'Shop More' },
                    { id: 'cart_clear', title: 'Clear Cart' },
                  ],
                })
              : await provider.sendInteractiveMessage({
                  to: phone,
                  bodyText: replyText,
                  buttons: [
                    { id: 'menu_shop', title: 'Shop Products' },
                    { id: 'menu_track', title: 'Track My Order' },
                  ],
                })
          // ── 4. Start Checkout ──
          } else if (replyId === 'cart_checkout' || /^(checkout|buy|order now|proceed)$/.test(lowerText)) {
            if (!cart.items.length) {
              replyText = medjoolStep1Caption
              sendRes = await provider.sendImageMessage({
                to: phone,
                imageUrl: medjoolPhotoUrl,
                caption: medjoolStep1Caption,
              })
            } else {
              cart.checkout_step = 'collect_name'
              await saveCart(cart)
              replyText = `${formatCartSummary(cart)}\n\nLet's complete your order right here!\n*Step 1/3:* Please reply with your *Full Name*:`
              sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
            }
          // ── 5. Confirm & Generate Live Razorpay Payment Link ──
          } else if (replyId === 'checkout_pay' || (cart.checkout_step === 'confirm_summary' && /^(confirm|pay|pay now|yes)$/.test(lowerText))) {
            const orderRes = await createWhatsAppOrderAndPaymentLink(cart)
            if (orderRes.success && orderRes.paymentUrl) {
              replyText = [
                `✅ *Order ${orderRes.orderNumber} Created!*`,
                `💰 Payable Amount: *₹${orderRes.total}*`,
                '',
                `Tap the secure link below to pay via *UPI, Card, or NetBanking*:`,
                orderRes.paymentUrl,
                '',
                `As soon as payment completes, we'll confirm and dispatch via Shadowfax! Reply *Track My Order* anytime.`,
              ].join('\n')
              cart.last_order_id = orderRes.orderNumber
              cart.items = []
              cart.checkout_step = 'browsing'
              await saveCart(cart)
            } else {
              replyText = `We couldn't generate your payment link right now (${orderRes.error || 'please try again'}). Reply *CHECKOUT* to retry.`
            }
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
          // ── 6. Checkout Step Handlers (Name → Address → PIN → Summary) ──
          } else if (cart.checkout_step === 'collect_name' && rawText.length >= 2) {
            cart.customer_name = rawText
            cart.checkout_step = 'collect_address'
            await saveCart(cart)
            replyText = `Thanks, *${rawText}*!\n*Step 2/3:* Please reply with your complete *Delivery Address* (House/Flat, Area, City):`
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
          } else if (cart.checkout_step === 'collect_address' && rawText.length >= 6) {
            const pinMatch = rawText.match(/\b([1-9][0-9]{5})\b/)
            if (pinMatch) {
              const parts = rawText.split(/,|\n/).map((s) => s.trim()).filter(Boolean)
              if (!cart.customer_name && parts.length >= 2) {
                cart.customer_name = parts[0]
                cart.delivery_address = parts.slice(1).join(', ')
              } else {
                cart.delivery_address = rawText
              }
              cart.pincode = pinMatch[1]
              cart.checkout_step = 'payment_pending'
              const orderRes = await createWhatsAppOrderAndPaymentLink(cart)
              if (orderRes.success && orderRes.paymentUrl) {
                cart.last_order_id = orderRes.orderNumber
                cart.checkout_step = 'browsing'
                cart.items = []
                await saveCart(cart)
                replyText = [
                  `✅ *Order ${orderRes.orderNumber} Created!*`,
                  `💰 Total Payable: *₹${orderRes.total}* (Free Delivery)`,
                  `📍 Delivery: ${cart.delivery_address}, PIN: ${cart.pincode}`,
                  '',
                  `Pay securely via *UPI / Card / NetBanking* (Razorpay):`,
                  orderRes.paymentUrl,
                  '',
                  `Reply *CONFIRM* again if you need a retry link.`,
                ].join('\n')
              } else {
                cart.checkout_step = 'confirm_summary'
                await saveCart(cart)
                replyText = `We couldn't generate your Razorpay link right now (${orderRes.error || 'temporary issue'}). Reply *CONFIRM* to retry immediately.`
              }
              sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
            } else {
              cart.delivery_address = rawText
              cart.checkout_step = 'collect_pincode'
              await saveCart(cart)
              replyText = `Got it! Please reply with your 6-digit *PIN code*:`
              sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
            }
          } else if (cart.checkout_step === 'collect_pincode') {
            if (!isValidIndianPincode(rawText)) {
              replyText = `That doesn't look like a valid 6-digit Indian PIN code. Please try again (e.g. *201301*):`
              sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
            } else {
              cart.pincode = rawText.trim()
              cart.checkout_step = 'confirm_summary'
              await saveCart(cart)
              replyText = [
                formatCartSummary(cart),
                '',
                `👤 *Name:* ${cart.customer_name}`,
                `📍 *Address:* ${cart.delivery_address}, PIN: ${cart.pincode}`,
                '',
                `Ready to place your order?`,
              ].join('\n')
              sendRes = await provider.sendInteractiveMessage({
                to: phone,
                bodyText: replyText,
                buttons: [
                  { id: 'checkout_pay', title: 'Pay Now (UPI/Card)' },
                  { id: 'cart_view', title: 'Edit Cart' },
                  { id: 'cart_clear', title: 'Cancel' },
                ],
              })
            }
          // ── 7. Add Product to Cart (by button or "ADD <name>") ──
          } else if (replyId.startsWith('add_') || /^add\s+/i.test(rawText)) {
            const query = replyId.startsWith('add_')
              ? replyId.slice(4).replace(/[_-]/g, ' ')
              : rawText.replace(/^add\s+/i, '').trim()
            const matches = searchLiveCatalogue(query, undefined, 1)
            const picked =
              matches[0] ||
              getFeaturedCatalogue()[Math.max(0, Number(query) - 1)] ||
              getFeaturedCatalogue()[0]
            if (picked) {
              const variant = picked.variants?.[0]
              const unitPrice = variant?.retailPrice ?? picked.retailPrice
              const variantLabel = variant?.label || 'Standard'
              const existing = cart.items.find((i) => i.productId === picked.id && i.variantLabel === variantLabel)
              if (existing) existing.quantity += 1
              else {
                cart.items.push({
                  productId: picked.id,
                  slug: picked.slug,
                  name: picked.name,
                  variantLabel,
                  unitPrice,
                  quantity: 1,
                })
              }
              cart.checkout_step = 'browsing'
              try {
                await saveCart(cart)
              } catch (saveErr) {
                console.error('[WhatsApp Webhook] saveCart failed (continuing reply):', saveErr)
              }
              replyText = `✅ Added *${picked.name}* (${variantLabel}) to your cart!\n\n${formatCartSummary(cart)}`
              sendRes = await provider.sendInteractiveMessage({
                to: phone,
                bodyText: replyText,
                buttons: [
                  { id: 'cart_checkout', title: 'Checkout Now' },
                  { id: 'menu_shop', title: 'Add More' },
                  { id: 'cart_view', title: 'View Cart' },
                ],
              })
            } else {
              replyText = `Couldn't find "${query}". Reply *SHOP* to browse products and add with one tap!`
              sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
            }
          // ── 8. Browse Products: Native WhatsApp Catalog ("View Catalog") + Photo fallback ──
          } else if (
            replyId === 'menu_shop' ||
            replyId === 'menu_bestsellers'
          ) {
            if (typeof provider.sendCatalogMessage === 'function') {
              replyText =
                'Browse our fresh single-origin Dry Fruits, Dates, Almonds, Cashews, Walnuts, Pistachios, Anjeer & Hampers right here inside WhatsApp!'
              sendRes = await provider.sendCatalogMessage({
                to: phone,
                bodyText: replyText,
                footerText: 'Free delivery above ₹1,500',
              })
            }
            if (!sendRes.success) {
              const items = getFeaturedCatalogue().slice(0, 4)
              for (let i = 0; i < items.length; i++) {
                const p = items[i]
                const price = p.variants?.[0]?.retailPrice ?? p.retailPrice
                const imgUrl = getWhatsAppImageUrl(p, baseUrl)
                const caption = `*${p.name}*\nPrice: ₹${price} | Origin: ${p.origin}\n\nReply *ADD ${p.name.split(' ')[0]}* to add to cart!`
                sendRes = imgUrl
                  ? await provider.sendImageMessage({ to: phone, imageUrl: imgUrl, caption })
                  : await provider.sendTextMessage({ to: phone, text: caption })
              }
            }
            replyText = 'Sent native NutyTales WhatsApp Catalog.'
          } else if (
            replyId === 'cat_dates' ||
            replyId === 'cat_nuts' ||
            replyId === 'cat_combos' ||
            /\b(dates?|khajoor|almonds?|badam|cashews?|kaju|walnuts?|akhrot|pistachios?|pista|anjeer|figs?|makhana|saffron|honey|combos?|gifts?)\b/.test(lowerText)
          ) {
            const keywordMap: Array<[RegExp, string]> = [
              [/\b(dates?|khajoor)\b/, 'dates'],
              [/\b(almonds?|badam)\b/, 'almond'],
              [/\b(cashews?|kaju)\b/, 'cashew'],
              [/\b(walnuts?|akhrot)\b/, 'walnut'],
              [/\b(pistachios?|pista)\b/, 'pistachio'],
              [/\b(anjeer|figs?)\b/, 'anjeer'],
              [/\bmakhana\b/, 'makhana'],
              [/\bsaffron\b/, 'saffron'],
              [/\bhoney\b/, 'honey'],
              [/\b(combos?|gifts?)\b/, 'signature'],
            ]
            const matchedKeyword = keywordMap.find(([re]) => re.test(lowerText))?.[1] || ''
            const items =
              replyId === 'cat_dates'
                ? searchLiveCatalogue('dates', undefined, 3)
                : replyId === 'cat_nuts'
                ? searchLiveCatalogue('almond', undefined, 1).concat(searchLiveCatalogue('cashew', undefined, 1), searchLiveCatalogue('walnut', undefined, 1))
                : replyId === 'cat_combos'
                ? searchLiveCatalogue('signature', undefined, 3)
                : searchLiveCatalogue(matchedKeyword, undefined, 3)

            for (let i = 0; i < items.length; i++) {
              const p = items[i]
              const price = p.variants?.[0]?.retailPrice ?? p.retailPrice
              const imgUrl = getWhatsAppImageUrl(p, baseUrl)
              const caption = `${i + 1}. *${p.name}*\nPrice: ₹${price} | Origin: ${p.origin}\n\nReply *ADD ${p.name.split(' ')[0]}* to add to cart right here!`
              if (imgUrl) {
                sendRes = await provider.sendImageMessage({ to: phone, imageUrl: imgUrl, caption })
              } else {
                sendRes = await provider.sendTextMessage({ to: phone, text: caption })
              }
            }

            const quickAddButtons = items.slice(0, 2).map((p) => ({
              id: `add_${p.name.split(' ')[0].toLowerCase()}`,
              title: `Add ${p.name.split(' ')[0]}`.slice(0, 20),
            }))
            await provider.sendInteractiveMessage({
              to: phone,
              bodyText: 'Tap to add to your WhatsApp cart or view checkout:',
              buttons: [
                ...quickAddButtons,
                { id: 'cart_view', title: `View Cart (${cart.items.reduce((s, x) => s + x.quantity, 0)})` },
              ],
            })
            replyText = `Sent ${items.length} products with photos.`
          // ── 9. In-WhatsApp Live Order Tracking (ONLY on explicit track/order status or Order ID) ──
          } else if (
            replyId === 'menu_track' ||
            /\b(track|order status|where is my order|my order)\b/.test(lowerText) ||
            /nt-(ord|wa)-\d{4}-\d+/i.test(lowerText)
          ) {
            const orderMatch = rawText.match(/NT-(?:ORD|WA)-\d{4}-\d+/i)
            replyText = await lookupOrderForWhatsApp({
              orderNumber: orderMatch?.[0],
              phone: orderMatch ? undefined : phone,
            })
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
          // ── 10. Open-ended AI Shopping Assistant ──
          } else {
            const aiResponse = await NutyTalesAiAssistant.processMessage({
              contactId: contact.id,
              conversationId: conversation.id,
              incomingText: inbound.text || '',
              customerPhone: phone,
              customerName: contact.name,
            })
            replyText = aiResponse.replyText
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
          }

          if (!sendRes.success) {
            await enqueueOpsJob({
              brandId: 'nutytales',
              jobType: 'send_whatsapp',
              payload: { to: phone, text: replyText },
              idempotencyKey: `retry_send_${inbound.messageId}`,
            })
            await recordOpsIncident({
              brandId: 'nutytales',
              component: 'whatsapp_outbound',
              severity: 'MEDIUM',
              title: 'Outbound WhatsApp send failed; queued for retry',
              diagnostic: { inboundMessageId: inbound.messageId, error: sendRes.error || 'unknown' },
            })
          }

          await WhatsAppDbService.recordMessage({
            conversationId: conversation.id,
            contactId: contact.id,
            direction: 'OUTBOUND',
            senderType: 'AI',
            senderName: 'Nuty Tales AI Assistant',
            messageType: 'text',
            body: replyText,
            metaMessageId: sendRes.messageId,
          })
        } catch (aiErr: unknown) {
          const msg = aiErr instanceof Error ? aiErr.message : String(aiErr)
          console.error('[Meta WhatsApp Webhook] AI Assistant error:', msg)
          await recordOpsIncident({
            brandId: 'nutytales',
            component: 'ai_assistant',
            severity: 'HIGH',
            title: 'AI Assistant processing failed',
            diagnostic: { inboundMessageId: inbound.messageId, error: msg },
          })
        }
      } else {
        console.info(
          `[Meta WhatsApp Webhook] Message stored in ledger. Auto-reply deferred (enabled=${isAutoReplyEnabled}).`
        )
      }
    }

    // Always acknowledge Meta with HTTP 200 OK
    return NextResponse.json({ status: 'success' }, { status: 200 })
  } catch (err: any) {
    console.error('[Meta WhatsApp Webhook] Unhandled exception:', err)
    return NextResponse.json({ error: 'Internal server error processing webhook' }, { status: 500 })
  }
}
