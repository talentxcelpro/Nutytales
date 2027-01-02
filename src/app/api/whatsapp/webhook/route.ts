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
import { suppressPendingFollowUps, scheduleRetentionFollowUps } from '@/lib/whatsapp/retention-engine'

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
        await suppressPendingFollowUps(phone, 'opted_out')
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

      // E. Auto-reply gate: skip automated replies for courier/vendor/internal/silent allowlist
      const senderLabel = `${contact.name || ''} ${inbound.contactName || ''}`.toLowerCase()
      const textLowerForGuard = (inbound.text || '').toLowerCase()
      const silentAllowlist = (process.env.WHATSAPP_SILENT_NUMBERS || '')
        .split(',')
        .map((n) => n.replace(/\D/g, '').slice(-10))
        .filter((n) => n.length === 10)
      const phoneLast10 = phone.replace(/\D/g, '').slice(-10)
      const isSystemOrCourier =
        silentAllowlist.includes(phoneLast10) ||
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

          // ── Language Mirroring Helper (English vs Hindi/Hinglish) ──
          const isHinglish =
            /[\u0900-\u097F]/.test(rawText) ||
            /\b(namaste|kya|kaise|bhaav|daam|kitna|bhejo|bejo|chahiye|nahi|haan|mujhe|apna|milega|karna|kardo|yahi|agar|hai|kaju|khajoor|khajur|kajur|akhrot|badam|paise|kab|kahan|melega|chahie)\b/i.test(
              lowerText
            )
          const lang: 'en' | 'hi' = isHinglish ? 'hi' : 'en'
          cart.language = lang

          let replyText = ''
          let detectedStep = cart.checkout_step
          let detectedIntent = 'general'
          let paymentLinkUsed: string | undefined
          let sendRes: { success: boolean; messageId: string; error?: string } = { success: false, messageId: '' }

          // ── Command Guard helper: commands are NEVER saved as customer name/address ──
          const isReservedCommand = /^(1|2|3|add|confirm|yes|y|ok|ha|haan|shop|checkout|more|pic|photo|photos|agent|human|clear|cancel|hi|hello|hey|namaste|start|menu|track)$/i.test(rawText)
          const medjoolPhotoUrl = `${baseUrl}/images/dates-box-250g.jpg`
          const medjoolXlPhotoUrl = `${baseUrl}/images/medjool-xl-jumbo.jpg`
          const medjoolTrialPhotoUrl = `${baseUrl}/images/dates-box-250g.jpg`
          const medjoolStep1Caption =
            lang === 'hi'
              ? 'Royal Medjool Dates (Khajoor)\n' +
                '1. Normal 1kg ₹1,499 (FREE Delivery)\n' +
                '2. XL Jumbo 1kg ₹1,899 (FREE Delivery)\n' +
                '3. Trial packs (250g ₹469 / 500g ₹886)\n\n' +
                'Reply 1, 2 or 3. Partial COD: ₹399 advance, baaki delivery par. Full prepaid bhi available hai.\n' +
                'Dispatched from Noida · Details: https://nutytales.com/shop/medjool-dates-premium'
              : 'Royal Medjool Dates\n' +
                '1. Normal 1kg ₹1,499 (FREE Delivery)\n' +
                '2. XL Jumbo 1kg ₹1,899 (FREE Delivery)\n' +
                '3. Trial pack options (250g ₹469 / 500g ₹886)\n\n' +
                'Reply 1, 2 or 3. Partial COD: ₹399 advance, balance on delivery. Full prepaid also available.\n' +
                'Dispatched from Noida · Details: https://nutytales.com/shop/medjool-dates-premium'

          const hasRealAddress = Boolean(
            cart.delivery_address &&
              cart.pincode &&
              !/^(given above|same|same as above|above|already sent|already shared|see above)$/i.test(
                cart.delivery_address.trim()
              )
          )

          const buildStep2Caption = (label: string, price: number) => {
            const deliveryTag = price >= 1499 ? 'FREE delivery' : 'Delivery ₹99'
            if (hasRealAddress) {
              return lang === 'hi'
                ? `✅ ${label} ₹${price.toLocaleString('en-IN')}, ${deliveryTag}\n` +
                    `${cart.delivery_address}, PIN ${cart.pincode} par bhejun? Reply YES ya naya address bhejein.`
                : `✅ ${label} ₹${price.toLocaleString('en-IN')}, ${deliveryTag}\n` +
                    `Deliver to ${cart.delivery_address}, PIN ${cart.pincode}? Reply YES or send updated address.`
            }
            return lang === 'hi'
              ? `✅ ${label} ₹${price.toLocaleString('en-IN')}, ${deliveryTag}\n` +
                  `Order ke liye yeh 3 lines bhejein 👇\n` +
                  `Full Name:\n` +
                  `Full Address + PIN:\n` +
                  `Additional Phone (agar hai):`
              : `✅ ${label} ₹${price.toLocaleString('en-IN')}, ${deliveryTag}\n` +
                  `Please send these 3 lines 👇\n` +
                  `Full Name:\n` +
                  `Full Address + PIN:\n` +
                  `Additional Phone (if any):`
          }

          const findProductIntentKeyword = (text: string): string | null => {
            // Check dates FIRST (before kaju substring so "kajur" never matches Cashews!)
            if (/\b(medjool|khajoor|khajur|kajur|kajoor|khajoor|ajwa|kalmi|mabroom|safawi|anbara|sukkari|dates?)\b/i.test(text)) return 'dates'
            if (/\b(mix|mixed|mic|assorted|assortment|combo|dry ?fruits? ?mix)\b/i.test(text)) return 'assortment'
            if (/\b(walnuts?|akhrot|akhrod|akrot|kagzi)\b/i.test(text)) return 'walnut'
            if (/\b(anjeer|anjir|anjer|figs?)\b/i.test(text)) return 'anjeer'
            if (/\b(cashews?|kaju|kajo|kaaju|munthiri)\b/i.test(text)) return 'cashew'
            if (/\b(makhana|makana|fox ?nuts?|lotus ?seeds?)\b/i.test(text)) return 'makhana'
            if (/\b(almonds?|badam|badaam|mamra)\b/i.test(text)) return 'almond'
            if (/\b(pistachios?|pista|pishta)\b/i.test(text)) return 'pistachio'
            if (/\b(raisins?|kishmish|kismis|kismish|munakka|kishmis)\b/i.test(text)) return 'raisin'
            if (/\b(apricots?|khubani|khumani|jardalu)\b/i.test(text)) return 'apricot'
            if (/\b(chilgoza|pine ?nuts?)\b/i.test(text)) return 'chilgoza'
            if (/\b(cranberr(?:y|ies)|blueberr(?:y|ies)|berr(?:y|ies))\b/i.test(text)) return 'berry'
            if (/\b(chia|pumpkin|flax|seeds?)\b/i.test(text)) return 'seed'
            if (/\b(saffron|kesar|zafran|mongra)\b/i.test(text)) return 'saffron'
            if (/\b(honey|shehed|shahad)\b/i.test(text)) return 'honey'
            return null
          }

          const formatProductPhotoCaption = (p: any) => {
            const variants = (p.variants || []).slice(0, 4)
            const weightLines = variants.length
              ? variants
                  .map((v: any) => `${v.label} — ₹${Number(v.retailPrice).toLocaleString('en-IN')}`)
                  .join(' | ')
              : `₹${Number(p.retailPrice).toLocaleString('en-IN')}`
            const shortKey = p.name.split(' ')[0]
            return lang === 'hi'
              ? `*${p.name}*\n${weightLines}\nOrder ke liye *ADD ${shortKey}* reply karein.`
              : `*${p.name}*\n${weightLines}\nReply *ADD ${shortKey}* to order.`
          }

          
          // P0: Always use plain sendImageMessage (100% visible in BOTH Meta Business Suite Web Inbox & WhatsApp mobile/web!)
          const sendMedjoolCard = async () => {
            replyText = medjoolStep1Caption
            return provider.sendImageMessage({
              to: phone,
              imageUrl: medjoolPhotoUrl,
              caption: medjoolStep1Caption,
            })
          }

          const sendInstantPaymentLink = async (item: {
            productId: string
            slug: string
            name: string
            variantLabel: string
            unitPrice: number
            quantity: number
          }) => {
            cart.items = [item]
            const orderRes = await createWhatsAppOrderAndPaymentLink(cart)
            if (orderRes.success && orderRes.paymentUrl) {
              paymentLinkUsed = orderRes.paymentUrl
              detectedStep = 'payment_pending'
              cart.last_order_id = orderRes.orderNumber
              cart.checkout_step = 'browsing'
              cart.items = []
              await saveCart(cart)
              const freeTag = Number(orderRes.total) >= 1499 ? ' (FREE Delivery)' : ''
              replyText =
                lang === 'hi'
                  ? `⏳ *Payment Pending — Order #${orderRes.orderNumber}*\n` +
                    `${item.name} ${item.variantLabel} — Total ₹${Number(orderRes.total).toLocaleString('en-IN')}${freeTag}\n` +
                    `Partial COD: ₹399 advance abhi, ₹${Math.max(0, Number(orderRes.total) - 399).toLocaleString('en-IN')} delivery par.\n\n` +
                    `Full prepaid UPI / Card se pay karein 👇\n${orderRes.paymentUrl}\n\n` +
                    `Order tabhi confirm hoga jab Razorpay payment verify ho jayega. Payment ke baad tracking yahi milega.`
                  : `⏳ *Payment Pending — Order #${orderRes.orderNumber}*\n` +
                    `${item.name} ${item.variantLabel} — Total ₹${Number(orderRes.total).toLocaleString('en-IN')}${freeTag}\n` +
                    `Partial COD: ₹399 advance now, ₹${Math.max(0, Number(orderRes.total) - 399).toLocaleString('en-IN')} on delivery.\n\n` +
                    `Pay securely via UPI / Card 👇\n${orderRes.paymentUrl}\n\n` +
                    `Order is confirmed only after verified Razorpay payment. Tracking will be shared right here.`
            } else {
              replyText =
                lang === 'hi'
                  ? `Payment link retry needed (${orderRes.error || 'temporary issue'}). Fresh link ke liye dubara tap karein.`
                  : `Payment link retry needed (${orderRes.error || 'temporary issue'}). Please tap again for a fresh link.`
            }
            return provider.sendTextMessage({ to: phone, text: replyText })
          }

          // P0: Always use plain sendImageMessage so product photos + prices are 100% visible in Web Inbox & mobile!
          const sendProductCardWithButtons = async (p: any) => {
            const imgUrl = getWhatsAppImageUrl(p, baseUrl)
            replyText = `${formatProductPhotoCaption(p)}\nView page: ${baseUrl}/shop/${p.slug}`
            return imgUrl
              ? provider.sendImageMessage({ to: phone, imageUrl: imgUrl, caption: replyText })
              : provider.sendTextMessage({ to: phone, text: replyText })
          }

          // Any meaningful customer message suppresses old pending follow-ups immediately
          await suppressPendingFollowUps(phone, 'customer_replied')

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

          // ── 0.5a. Polite acknowledgement / decline (NEVER loop back to product menu!) ──
          } else if (/^(no|nope|nahi|not now|later|baad mein|thanks|thank you|thx|ok|okay|done|accha)$/i.test(rawText.trim())) {
            detectedIntent = 'polite_ack'
            replyText =
              /^(no|nope|nahi|not now|later|baad mein)$/i.test(rawText.trim())
                ? lang === 'hi'
                  ? 'Koi baat nahi 🙏 Jab bhi order karna ho ya koi dry fruit chahiye ho, bas message kar dijiye.'
                  : 'No problem at all 🙏 Message us anytime when you are ready to order or need help with any dry fruit.'
                : lang === 'hi'
                ? 'Shukriya 🙏 Koi bhi sawaal ho ya order complete karna ho to bas yahi message karein.'
                : 'You are welcome 🙏 Message us anytime if you need help or want to complete your order.'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.5a2. Ambiguous / mixed-word enquiry ("mishmash") — NEVER assume Medjool! ──
          } else if (/\bmish\s*mash\b/i.test(lowerText)) {
            detectedIntent = 'clarification_needed'
            replyText =
              lang === 'hi'
                ? 'Kya aapko Mixed Dry Fruits / Signature Assortment chahiye? Kripya product ka naam confirm karein (Mix Dry Fruits, Badam, Kaju, Akhrot, Anjeer, Kishmish, ya Dates).'
                : 'Did you mean our Mixed Dry Fruits / Signature Assortment? Please confirm the product you are looking for (Mixed Dry Fruits, Almonds, Cashews, Walnuts, Anjeer, Raisins, or Dates).'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.5a3. Live Order Tracking (ALWAYS runs BEFORE collect_address / collect_pincode so "Where is my order" is NEVER treated as an address!) ──
          } else if (
            replyId === 'menu_track' ||
            /\b(track|order status|where is my order|my order)\b/.test(lowerText) ||
            /nt-(ord|wa)-\d{4}-\d+/i.test(lowerText)
          ) {
            detectedIntent = 'order_tracking'
            const orderMatch = rawText.match(/NT-(?:ORD|WA)-\d{4}-\d+/i)
            replyText = await lookupOrderForWhatsApp({
              orderNumber: orderMatch?.[0],
              phone: orderMatch ? undefined : phone,
            })
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.5b. COD inquiry (consistent Partial COD ₹199 terms EVERYWHERE — never contradicts!) ──
          } else if (/\b(cod|cash on d[ie]l+i?v[ae]?ry|cash d[ie]l+i?v[ae]?ry)\b/i.test(lowerText)) {
            detectedIntent = 'cod_inquiry'
            replyText =
              lang === 'hi'
                ? 'Haan! *Partial COD available hai:* sirf *₹399 advance* via UPI, baaki amount delivery par. *Full prepaid* (UPI/Card) bhi available hai.\n\n' +
                  'Royal Medjool Dates:\n1. Normal 1kg ₹1,499 (FREE Delivery)\n2. XL Jumbo 1kg ₹1,899 (FREE Delivery)\n3. Trial packs (250g ₹469 / 500g ₹886)\n\nReply 1, 2 or 3.'
                : 'Yes! *Partial COD is available:* pay just *₹399 advance* via UPI, balance on delivery. *Full prepaid* (UPI/Card) is also available.\n\n' +
                  'Royal Medjool Dates:\n1. Normal 1kg ₹1,499 (FREE Delivery)\n2. XL Jumbo 1kg ₹1,899 (FREE Delivery)\n3. Trial packs (250g ₹469 / 500g ₹886)\n\nReply 1, 2 or 3.'
            sendRes = await provider.sendImageMessage({ to: phone, imageUrl: medjoolPhotoUrl, caption: replyText })

          // ── 0.5b2. Location / "kaha se ho" intent ──
          } else if (/(kahan?\s*se\s*ho|\bwhere are you from\b|\bwhere r u from\b|\byour location\b|\blocation\b|\baapka address\b|\bdispatch from\b|\bwhich city\b)/i.test(lowerText)) {
            detectedIntent = 'location_info'
            replyText =
              lang === 'hi'
                ? 'Hum *Noida (Delhi-NCR)* se fresh packed dry fruits aur dates poore India mein *2–5 business days* mein dispatch karte hain (Delhi-NCR/Metro 2–3 din). FSSAI #22724441000048.\n\nRoyal Medjool order karne ke liye *1* (Normal 1kg ₹1,499, FREE delivery) ya *2* (XL Jumbo 1kg ₹1,899, FREE delivery) reply karein.'
                : 'We dispatch fresh-packed dates and dry fruits from *Noida (Delhi-NCR)* across all of India in *2–5 business days* (2–3 days Delhi-NCR & metros). FSSAI #22724441000048.\n\nTo order Royal Medjool, reply *1* (Normal 1kg ₹1,499, FREE delivery) or *2* (XL Jumbo 1kg ₹1,899, FREE delivery).'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.5b3. "Other variety" / all dates varieties intent ──
          } else if (/\b(other variet(?:y|ies)|more variet(?:y|ies)|all dates|aur kaun si|doosri variety|dusri variety|other dates)\b/i.test(lowerText)) {
            detectedIntent = 'other_date_varieties'
            const { PRODUCTS } = await import('@/lib/products-data')
            const others = ['royal-ajwa-dates-madinah', 'kalmi-dates-madinah', 'mabroom-dates-saudi']
              .map((slug) => PRODUCTS.find((p) => p.slug === slug))
              .filter(Boolean)
            const lines = others.map((p) => {
              const kgPrice = p!.variants?.find((v) => v.sizeG === 1000)?.retailPrice ?? p!.retailPrice
              return `🌴 *${p!.name}* — ₹${Number(kgPrice).toLocaleString('en-IN')}/kg`
            })
            replyText =
              lang === 'hi'
                ? `Hamare baaki top khajoor varieties:\n\n${lines.join('\n')}\n\nSaari 16 varieties yahan dekhein: ${baseUrl}/dates\n\nOrder karne ke liye naam likhein (Ajwa / Kalmi / Mabroom) ya Royal Medjool ke liye *1* / *2* reply karein.`
                : `Our other top date varieties:\n\n${lines.join('\n')}\n\nSee all varieties here: ${baseUrl}/dates\n\nReply with the name (Ajwa / Kalmi / Mabroom) or *1* / *2* for Royal Medjool.`
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.5c. Objection: Discount / Price too high (no fake coupons!) ──
          } else if (/\b(discount|offer|coupon|less|expensive|mehnga|kam karo|best price|too high|price high|costly)\b/i.test(lowerText)) {
            detectedIntent = 'objection_price'
            replyText =
              lang === 'hi'
                ? 'Hum Jordan Valley direct-origin fresh grade stock dete hain isliye price fixed aur genuine hai (koi artificial markup nahi). Dono 1kg Royal Medjool packs par FREE delivery shamil hai:\n\n' +
                  '🌴 1) Normal 1kg – ₹1,499\n🌴 2) XL Jumbo 1kg – ₹1,899\n\nKaun sa pack order karna chahenge? Reply 1 ya 2.'
                : 'Our prices reflect direct-origin Jordan Valley grade and freshness, with no inflated MRP games. Both 1kg Royal Medjool packs include FREE delivery:\n\n' +
                  '🌴 1) Normal 1kg – ₹1,499\n🌴 2) XL Jumbo 1kg – ₹1,899\n\nWhich pack would you like to order? Reply 1 or 2.'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.5d. Objection: Authenticity / Lab test / FSSAI (honest — never claim COA!) ──
          } else if (/\b(authentic|original|real|fake|asli|fssai|lab test|lab report|coa|certificate|quality|fresh|expiry|shelf life)\b/i.test(lowerText)) {
            detectedIntent = 'objection_authenticity'
            replyText =
              lang === 'hi'
                ? 'NutyTales authentic direct-origin dry fruits aur dates supply karta hai with valid FSSAI registration (#22724441000048) aur fresh batch packing. Hum independent third-party COA/lab report claim nahi karte, par fresh packed batch details order ke saath share kar sakte hain.\n\nKaun sa pack try karna chahenge? Reply 1 (Normal ₹1,499) ya 2 (XL Jumbo ₹1,899).'
                : 'NutyTales supplies authentic, direct-origin dates and dry fruits under valid FSSAI registration (#22724441000048). We do not claim independent third-party COA lab reports, and we can share batch packing details honestly before dispatch.\n\nWould you like to order Normal 1kg (reply 1) or XL Jumbo 1kg (reply 2)?'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.5e. Product comparison (Normal vs XL / Ajwa vs Medjool) ──
          } else if (/\b(difference|compare|vs|better|farak)\b/i.test(lowerText) && /\b(ajwa|medjool|normal|xl|jumbo)\b/i.test(lowerText)) {
            detectedIntent = 'product_comparison'
            replyText =
              /\bajwa\b/i.test(lowerText)
                ? lang === 'hi'
                  ? 'Ajwa (Madinah) chhota, dark aur soft mild sweetness wala hota hai. Royal Medjool (Jordan Valley) bada, fleshy aur rich caramel-sweet hota hai.\n\nRoyal Medjool order karne ke liye 1 (Normal ₹1,499) ya 2 (XL Jumbo ₹1,899) reply karein.'
                  : 'Ajwa (Madinah) is smaller, dark, and mildly sweet. Royal Medjool (Jordan Valley) is larger, plumper, and rich caramel-sweet.\n\nReply 1 for Normal Medjool 1kg (₹1,499) or 2 for XL Jumbo 1kg (₹1,899).'
                : lang === 'hi'
                ? 'Dono same Jordan Valley Royal Medjool hain — XL Jumbo (₹1,899/kg) top-5% bada size aur zyada fleshy hai, jabki Normal (₹1,499/kg) daily family use ke liye best value hai. Dono par Free delivery hai.\n\nReply 1 (Normal) ya 2 (XL Jumbo).'
                : 'Both are Jordan Valley Royal Medjool — XL Jumbo (₹1,899/kg) is hand-sorted larger and plumper, while Normal (₹1,499/kg) is great value for daily family use. Both include Free delivery.\n\nReply 1 for Normal or 2 for XL Jumbo.'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.6. Post-payment OR plain address + 6-digit PIN: save to paid last_order_id OR create payment link ──
          } else if (
            /\b([1-9][0-9]{5})\b/.test(rawText) &&
            !/nt-(?:ord|wa)-\d{4}-\d+/i.test(rawText) &&
            !/\b(track|order status|where is my order|my order)\b/i.test(lowerText) &&
            (rawText.trim().length >= 12 ||
              /^\s*(yes|confirm|ha|haan|ok)\b/i.test(rawText) ||
              /full\s*name|address\s*\+?\s*pin|phone\s*number/i.test(rawText))
          ) {
            const pinMatch = rawText.match(/\b([1-9][0-9]{5})\b/)!
            const nameLabel = rawText.match(/full\s*name\s*:\s*(.+)/i)?.[1]?.trim()
            const phoneLabel = rawText.match(/phone(?:\s*number)?[^:]*:\s*([+0-9][0-9\s-]{6,})/i)?.[1]?.trim()
            const addrLabel = rawText.match(/full\s*address(?:\s*\+?\s*pin)?\s*:\s*(.+)/i)?.[1]?.trim()
            const cleaned = rawText.replace(/^\s*(yes|confirm|ha|haan|ok)[,\s:-]*/i, '').trim()
            const parts = cleaned.split(/,|\n/).map((x) => x.trim()).filter(Boolean)

            const resolvedName = nameLabel || (parts.length >= 2 ? parts[0] : cart.customer_name || contact.name || 'Customer')
            const resolvedAddress = addrLabel || (parts.length >= 2 ? parts.slice(1).join(', ') : cleaned)
            const resolvedPhone = phoneLabel || phone

            // If cart is empty and customer already has a recent order (post-payment address submission!), attach address directly to that order!
            if (!cart.items.length && cart.last_order_id) {
              detectedIntent = 'post_payment_address_saved'
              const { getSupabaseAdmin } = await import('@/lib/supabase')
              const supabase = getSupabaseAdmin()
              if (supabase) {
                await supabase
                  .from('store_orders')
                  .update({
                    customer_name: resolvedName,
                    customer_phone: resolvedPhone,
                    shipping_address: {
                      address_line1: resolvedAddress,
                      pincode: pinMatch[1],
                      country: 'IN',
                      source: 'whatsapp_post_payment_form',
                    },
                    updated_at: new Date().toISOString(),
                  })
                  .eq('order_number', cart.last_order_id)
              }
              cart.customer_name = resolvedName
              cart.delivery_address = resolvedAddress
              cart.pincode = pinMatch[1]
              await saveCart(cart)
              replyText =
                lang === 'hi'
                  ? `Address saved ✅ Order #${cart.last_order_id} dispatch ke liye ready hai!\n👤 ${resolvedName}\n📱 ${resolvedPhone}\n📍 ${resolvedAddress} (PIN: ${pinMatch[1]})\n\nShadowfax tracking yahi share karenge.`
                  : `Address saved ✅ Order #${cart.last_order_id} is ready for dispatch!\n👤 ${resolvedName}\n📱 ${resolvedPhone}\n📍 ${resolvedAddress} (PIN: ${pinMatch[1]})\n\nWe'll share Shadowfax tracking right here.`
              sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
            } else {
              detectedIntent = 'step3_order_create'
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
              cart.customer_name = resolvedName
              cart.delivery_address = resolvedAddress
              cart.pincode = pinMatch[1]
              const orderRes = await createWhatsAppOrderAndPaymentLink(cart)
              if (orderRes.success && orderRes.paymentUrl) {
                paymentLinkUsed = orderRes.paymentUrl
                detectedStep = 'payment_pending'
                const firstItem = cart.items[0]
                replyText =
                  lang === 'hi'
                    ? `Order confirmed ✅ ${firstItem.name} ${firstItem.variantLabel} ₹${Number(orderRes.total).toLocaleString('en-IN')}\n` +
                      `Pay here 👉 ${orderRes.paymentUrl}\n` +
                      `Payment ke baad confirmation + tracking yahi milega.`
                    : `Order confirmed ✅ ${firstItem.name} ${firstItem.variantLabel} ₹${Number(orderRes.total).toLocaleString('en-IN')}\n` +
                      `Pay here 👉 ${orderRes.paymentUrl}\n` +
                      `You will receive confirmation + tracking right here after payment.`
                cart.last_order_id = orderRes.orderNumber
                cart.checkout_step = 'browsing'
                cart.items = []
                await saveCart(cart)
              } else {
                cart.checkout_step = 'confirm_summary'
                await saveCart(cart)
                replyText =
                  lang === 'hi'
                    ? `Payment link banane mein dikkat aayi (${orderRes.error || 'temporary issue'}). Fresh link ke liye YES reply karein.`
                    : `Could not generate payment link (${orderRes.error || 'temporary issue'}). Reply YES for a fresh Razorpay link.`
              }
              sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
            }

          // ── 0.6b. Partial form / address without PIN (NEVER restart to menu!) ──
          } else if (
            (/full\s*name\s*:|full\s*address/i.test(rawText) ||
              (rawText.length >= 15 &&
                /\b(sector|flat|house|plot|road|street|nagar|colony|apartment|apt|tower|floor|block|lane|marg|vihar|enclave|wishtown|jaypee)\b/i.test(
                  lowerText
                ))) &&
            !/\b([1-9][0-9]{5})\b/.test(rawText)
          ) {
            detectedIntent = 'form_incomplete'
            const nameLabel = rawText.match(/full\s*name\s*:\s*(.+)/i)?.[1]?.trim()
            const addrLabel = rawText.match(/full\s*address(?:\s*\+?\s*pin)?\s*:\s*(.+)/i)?.[1]?.trim()
            if (nameLabel) cart.customer_name = nameLabel
            cart.delivery_address = addrLabel || rawText
            cart.checkout_step = 'collect_pincode'
            await saveCart(cart)
            replyText =
              lang === 'hi'
                ? 'Address mil gaya! Sirf aapka 6-digit PIN code bhejein (e.g. 201304), main payment link turant bhejta hoon.'
                : 'Got your address! Please reply with just your 6-digit PIN code (e.g. 201304) and I will send your payment link right away.'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.7. STEP 3 prefilled: plain "YES" when address & PIN already saved ──
          } else if (
            /^\s*(yes|confirm|ha|haan)\s*$/i.test(rawText) &&
            cart.delivery_address &&
            cart.pincode &&
            cart.items.length > 0
          ) {
            detectedIntent = 'step3_prefilled_order_create'
            const orderRes = await createWhatsAppOrderAndPaymentLink(cart)
            if (orderRes.success && orderRes.paymentUrl) {
              paymentLinkUsed = orderRes.paymentUrl
              detectedStep = 'payment_pending'
              const firstItem = cart.items[0]
              replyText =
                lang === 'hi'
                  ? `Order confirmed ✅ ${firstItem.name} ${firstItem.variantLabel} ₹${Number(orderRes.total).toLocaleString('en-IN')}\n` +
                    `Pay here 👉 ${orderRes.paymentUrl}\n` +
                    `Payment ke baad confirmation + tracking yahi milega.`
                  : `Order confirmed ✅ ${firstItem.name} ${firstItem.variantLabel} ₹${Number(orderRes.total).toLocaleString('en-IN')}\n` +
                    `Pay here 👉 ${orderRes.paymentUrl}\n` +
                    `You will receive confirmation + tracking right here after payment.`
              cart.last_order_id = orderRes.orderNumber
              cart.checkout_step = 'browsing'
              cart.items = []
              await saveCart(cart)
            } else {
              replyText =
                lang === 'hi'
                  ? `Payment link retry needed (${orderRes.error || 'temporary issue'}). Fresh link ke liye YES reply karein.`
                  : `Payment link retry needed (${orderRes.error || 'temporary issue'}). Reply YES to get a fresh Razorpay link.`
            }
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.8. Unsupported / ad-click / voice / empty inbound (send Medjool Step 1 photo card for ad clicks, polite ask for voice/empty — NEVER old menu!) ──
          } else if (
            inbound.type === 'unsupported' ||
            rawText.includes('Unsupported Message Type')
          ) {
            detectedIntent = 'step1_ad_click'
            detectedStep = 'browsing'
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
          } else if (
            !rawText &&
            (inbound.type === 'audio' || inbound.type === 'image' || inbound.type === 'video')
          ) {
            detectedIntent = 'unsupported_media'
            replyText =
              lang === 'hi'
                ? 'Kripya product ka naam ya photo caption bhejein (jaise Medjool, Walnut, Anjeer, Kaju, Makhana).'
                : 'Please send the product name or a photo caption (e.g. Medjool, Walnut, Anjeer, Cashew, Makhana).'
            sendRes = await provider.sendTextMessage({ to: phone, text: replyText })

          // ── 0.9. Product-specific photo + ALL weights/prices (Walnut/Anjeer/Kaju/Makhana/Mix/Almond/Pista — NEVER substitute Medjool!) ──
          } else if (
            (() => {
              const kw = findProductIntentKeyword(lowerText)
              return Boolean(kw && kw !== 'dates' && !/^add\s+/i.test(rawText) && !replyId.startsWith('add_'))
            })()
          ) {
            const kw = findProductIntentKeyword(lowerText)!
            detectedIntent = `product_${kw}`
            const preferredSlugMap: Record<string, string> = {
              walnut: 'california-premium-walnuts',
              almond: 'california-almonds-premium',
              cashew: 'w240-premium-cashews',
            }
            const preferredSlug = preferredSlugMap[kw]
            const matched =
              (preferredSlug ? searchLiveCatalogue(preferredSlug, undefined, 1)[0] : undefined) ||
              searchLiveCatalogue(kw, undefined, 1)[0]
            if (matched) {
              sendRes = await sendProductCardWithButtons(matched)
            } else {
              sendRes = await sendMedjoolCard()
            }

          // ── 1. STEP 1 — Medjool Interactive Photo Card with Tap-able Buttons ──
          } else if (
            /^(hi|hello|hey|namaste|start|menu|pic|photo|photos|dates?|khajoor|khajur|kajur|medjool)$/i.test(rawText) ||
            (/\b(medjool|khajoor|khajur|kajur|kajoor|dates?)\b/.test(lowerText) &&
              /\b(price|rate|cost|kitna|bhaav|kin na|pic|photo|photos|bejo|bhejo|details|info|available|what)\b/.test(lowerText)) ||
            (/\b(can'?t|cannot|not|no|don'?t|do not|small|home|family|daily|personal)\b.{0,25}\bbulk\b|\b(1|2|1-2|1,2)\s*(kg|kilo|kilos)\b/.test(lowerText) &&
              !(/\b(1[0-9]|[2-9][0-9]|\d{3,})\s*kg\b/.test(lowerText)))
          ) {
            detectedIntent = 'step1_medjool'
            detectedStep = 'browsing'
            if (cart.items.some((i) => !i.slug.includes('medjool'))) {
              cart.items = []
            }
            cart.checkout_step = 'browsing'
            await saveCart(cart)
            sendRes = await sendMedjoolCard()

          // ── 1b. STEP 2 — Instant Razorpay Payment Link on Tap (NO pre-payment address form!) ──
          } else if (
            replyId === 'buy_medjool_normal' ||
            lowerText === '1' ||
            /\badd\s+normal\b/i.test(rawText)
          ) {
            detectedIntent = 'instant_pay_medjool_normal'
            sendRes = await sendInstantPaymentLink({
              productId: 'dat-001',
              slug: 'medjool-dates-premium',
              name: 'Royal Medjool Dates (Normal)',
              variantLabel: '1 kg',
              unitPrice: 1499,
              quantity: 1,
            })
          } else if (
            replyId === 'buy_medjool_xl' ||
            lowerText === '2' ||
            /\badd\s+(xl|jumbo)\b/i.test(rawText)
          ) {
            detectedIntent = 'instant_pay_medjool_xl'
            sendRes = await sendInstantPaymentLink({
              productId: 'dat-001-xl',
              slug: 'royal-medjool-dates-xl-jumbo',
              name: 'Royal Medjool Dates (XL Jumbo)',
              variantLabel: '1 kg',
              unitPrice: 1899,
              quantity: 1,
            })
          } else if (lowerText === '3') {
            detectedIntent = 'trial_pack_options'
            replyText =
              lang === 'hi'
                ? 'Royal Medjool Trial Packs (250g & 500g):\n\n' +
                  'A) Normal 250g — ₹469 (+ ₹99 delivery)\n' +
                  'B) Normal 500g — ₹886 (+ ₹99 delivery)\n' +
                  'C) XL Jumbo 250g — ₹594 (+ ₹99 delivery)\n' +
                  'D) XL Jumbo 500g — ₹1,123 (+ ₹99 delivery)\n\n' +
                  'Instant UPI/Card link ke liye *A, B, C ya D* reply karein!\n' +
                  'Partial COD: ₹399 advance, baaki delivery par.'
                : 'Royal Medjool Trial Packs (250g & 500g):\n\n' +
                  'A) Normal 250g — ₹469 (+ ₹99 delivery)\n' +
                  'B) Normal 500g — ₹886 (+ ₹99 delivery)\n' +
                  'C) XL Jumbo 250g — ₹594 (+ ₹99 delivery)\n' +
                  'D) XL Jumbo 500g — ₹1,123 (+ ₹99 delivery)\n\n' +
                  'Reply *A, B, C or D* to get your instant UPI/Card payment link!\n' +
                  'Partial COD: ₹399 advance, balance on delivery.'
            sendRes = await provider.sendImageMessage({
              to: phone,
              imageUrl: medjoolTrialPhotoUrl,
              caption: replyText,
            })

          // ── 1b2. Trial pack A/B/C/D -> Instant Razorpay payment link right inside WhatsApp! ──
          } else if (/^(a|b|c|d)$/i.test(rawText.trim())) {
            const trialMap: Record<string, { productId: string; slug: string; name: string; variantLabel: string; unitPrice: number }> = {
              a: { productId: 'dat-001', slug: 'medjool-dates-premium', name: 'Royal Medjool Dates (Normal)', variantLabel: '250g', unitPrice: 469 },
              b: { productId: 'dat-001', slug: 'medjool-dates-premium', name: 'Royal Medjool Dates (Normal)', variantLabel: '500g', unitPrice: 886 },
              c: { productId: 'dat-001-xl', slug: 'royal-medjool-dates-xl-jumbo', name: 'Royal Medjool Dates (XL Jumbo)', variantLabel: '250g', unitPrice: 594 },
              d: { productId: 'dat-001-xl', slug: 'royal-medjool-dates-xl-jumbo', name: 'Royal Medjool Dates (XL Jumbo)', variantLabel: '500g', unitPrice: 1123 },
            }
            const pickedTrial = trialMap[rawText.trim().toLowerCase()]
            detectedIntent = `instant_pay_trial_${rawText.trim().toLowerCase()}`
            sendRes = await sendInstantPaymentLink({ ...pickedTrial, quantity: 1 })

          // ── 1c. MORE (upsell without breaking cart or checkout!) ──
          } else if (replyId === 'more_dryfruits' || /^more$/i.test(rawText)) {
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
          } else if (/^(confirm|yes|ha|haan|order)$/i.test(rawText) && cart.checkout_step === 'browsing') {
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
              imageUrl: firstItem.slug.includes('xl') ? medjoolXlPhotoUrl : medjoolPhotoUrl,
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
          // ── 4. Start Checkout (direct 1-message address form — NO slow Step 1/3!) ──
          } else if (replyId === 'cart_checkout' || /^(checkout|buy|order now|proceed)$/.test(lowerText)) {
            if (!cart.items.length) {
              replyText = medjoolStep1Caption
              sendRes = await provider.sendImageMessage({
                to: phone,
                imageUrl: medjoolPhotoUrl,
                caption: medjoolStep1Caption,
              })
            } else {
              cart.checkout_step = 'collect_address'
              await saveCart(cart)
              replyText =
                lang === 'hi'
                  ? `${formatCartSummary(cart)}\n\nOrder ke liye yeh 3 lines bhejein 👇\nFull Name:\nFull Address + PIN:\nAdditional Phone (agar hai):`
                  : `${formatCartSummary(cart)}\n\nPlease send these 3 lines 👇\nFull Name:\nFull Address + PIN:\nAdditional Phone (if any):`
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
              replyText =
                lang === 'hi'
                  ? 'Please valid 6-digit PIN code bhejein (e.g. 201304).'
                  : 'Please reply with a valid 6-digit PIN code (e.g. 201304).'
              sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
            } else {
              cart.pincode = rawText.trim()
              const orderRes = await createWhatsAppOrderAndPaymentLink(cart)
              if (orderRes.success && orderRes.paymentUrl) {
                paymentLinkUsed = orderRes.paymentUrl
                detectedStep = 'payment_pending'
                const firstItem = cart.items[0]
                replyText =
                  lang === 'hi'
                    ? `Order confirmed ✅ ${firstItem?.name || 'NutyTales Order'} ₹${Number(orderRes.total).toLocaleString('en-IN')}\n` +
                      `Pay here 👉 ${orderRes.paymentUrl}\n` +
                      `Payment ke baad confirmation + tracking yahi milega.`
                    : `Order confirmed ✅ ${firstItem?.name || 'NutyTales Order'} ₹${Number(orderRes.total).toLocaleString('en-IN')}\n` +
                      `Pay here 👉 ${orderRes.paymentUrl}\n` +
                      `You will receive confirmation + tracking right here after payment.`
                cart.last_order_id = orderRes.orderNumber
                cart.checkout_step = 'browsing'
                cart.items = []
                await saveCart(cart)
              } else {
                cart.checkout_step = 'confirm_summary'
                await saveCart(cart)
                replyText =
                  lang === 'hi'
                    ? `Payment link retry needed (${orderRes.error || 'temporary issue'}). Fresh link ke liye YES reply karein.`
                    : `Payment link retry needed (${orderRes.error || 'temporary issue'}). Reply YES for a fresh Razorpay link.`
              }
              sendRes = await provider.sendTextMessage({ to: phone, text: replyText })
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

          const promoterNumbers = (process.env.WHATSAPP_PROMOTER_NUMBERS || '9717845477')
            .split(',')
            .map((n) => n.replace(/\D/g, '').slice(-10))
            .filter((n) => n.length === 10)
          const isPromoter = promoterNumbers.includes(phoneLast10)
          console.info(
            JSON.stringify({
              tag: 'wa_sales_audit',
              phone: phone.slice(-4),
              isPromoter,
              intent: detectedIntent,
              language: lang,
              step: detectedStep,
              cartCount: cart.items.length,
              paymentLink: paymentLinkUsed || null,
              sent: sendRes.success,
              ts: new Date().toISOString(),
            })
          )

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

          // Schedule T+2h / T+4h / T+24h / T+48h retention follow-ups for active sales chats (non-blocking)
          if (
            sendRes.success &&
            !['human_handover', 'post_payment_address_saved', 'unsupported_media'].includes(detectedIntent)
          ) {
            await scheduleRetentionFollowUps({
              phone,
              intent: detectedIntent,
              language: lang,
              paymentUrl: paymentLinkUsed,
              stages: ['2h', '4h', '24h', '48h'],
              interactionId: inbound.messageId,
            })
          }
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
