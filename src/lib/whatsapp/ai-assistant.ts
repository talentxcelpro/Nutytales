// ─── Nuty Tales — AI Shopping & Customer Assistant ───────────────────────────
// Factual, catalogue-grounded conversational agent supporting English & Hindi
// Safe, deterministic boundaries for transactions with instant human escalation

import { PRODUCTS, Product } from '@/lib/products-data'
import { getSupabaseAdmin } from '@/lib/supabase'
import { WhatsAppDbService } from './db'
import {
  AiShoppingAssistantResponse,
  WhatsAppConversationStatus,
} from './types'

export class NutyTalesAiAssistant {
  /**
   * Processes an incoming customer message, matches intent, checks catalogue,
   * generates contextual answer, or escalates to human desk.
   */
  static async processMessage(params: {
    contactId: string
    conversationId: string
    incomingText: string
    customerPhone: string
    customerName?: string
  }): Promise<AiShoppingAssistantResponse> {
    const raw = (params.incomingText || '').trim()
    const lower = raw.toLowerCase()

    // 1. Check for Human Handover Requests or Escalation Triggers
    if (this.isHumanHandoverRequest(lower)) {
      await WhatsAppDbService.updateConversationStatus(
        params.conversationId,
        'HUMAN_TAKEOVER',
        undefined,
        `Customer requested human representative: "${raw}"`
      )

      return {
        replyText:
          'I am connecting you to a senior Nuty Tales concierge executive right away. 👨‍💼 ' +
          'Our team has been notified and will assist you shortly on this thread. You can also reach us at +91 97171 61809.',
        detectedIntent: 'human_handover',
        requiresHumanHandover: true,
        handoverReason: 'Customer requested human support',
      }
    }

    // 2. Detect Language: Hindi or English
    const isHindi = this.detectHindi(lower)

    // 2b. Numeric choice safety: "1" / "2" / "3" are NEVER order tracking in retail flows
    if (lower === '1') {
      return {
        replyText:
          'Great choice! *Royal Medjool Normal 1kg — ₹1,499 (Free Delivery)*.\nReply *CONFIRM* to share your Name, Address & PIN and get your Razorpay payment link.',
        detectedIntent: 'product_enquiry',
        requiresHumanHandover: false,
      }
    }
    if (lower === '2') {
      return {
        replyText:
          'Great choice! *Royal Medjool XL Jumbo 1kg — ₹1,899 (Free Delivery)*.\nReply *CONFIRM* to share your Name, Address & PIN and get your Razorpay payment link.',
        detectedIntent: 'product_enquiry',
        requiresHumanHandover: false,
      }
    }
    if (lower === '3') {
      return {
        replyText: 'See all NutyTales dates with photos & prices here: https://nutytales.com/shop?category=dates',
        detectedIntent: 'product_enquiry',
        requiresHumanHandover: false,
      }
    }

    // 3. Match Order Status & Tracking Enquiries (strict ID extraction — never capture English words like STATUS/REFERENCE)
    const rawOrderMatch =
      raw.match(/NT-(?:ORD|WA)-\d{4}-\d+/i) ||
      raw.match(/\border_[A-Za-z0-9]{8,}\b/i)
    if (
      rawOrderMatch ||
      /\b(track|order status|where is my order|kahan hai|kab aayega)\b/i.test(lower)
    ) {
      const orderId = rawOrderMatch ? rawOrderMatch[0].toUpperCase() : null

      if (orderId) {
        return {
          replyText: isHindi
            ? `Aapke order #${orderId} ka live status yahan dekhein: https://nutytales.com/orders/track?id=${encodeURIComponent(orderId)}`
            : `Track order #${orderId} live here: https://nutytales.com/orders/track?id=${encodeURIComponent(orderId)}`,
          detectedIntent: 'order_tracking',
          requiresHumanHandover: false,
        }
      } else {
        return {
          replyText: isHindi
            ? 'Kripya apna Order ID (jaise NT-ORD-2026-XXXXXX) bhejein, main live status abhi check karta hoon.'
            : 'Please share your Order ID (e.g. NT-ORD-2026-XXXXXX) and I will check live tracking right away.',
          detectedIntent: 'order_tracking_query',
          requiresHumanHandover: false,
        }
      }
    }

    // 4. Match Wedding Hampers & Corporate Gifting
    if (
      lower.includes('wedding') ||
      lower.includes('shaadi') ||
      lower.includes('hamper') ||
      lower.includes('gifting') ||
      lower.includes('corporate') ||
      lower.includes('trousseau')
    ) {
      return {
        replyText: isHindi
          ? 'Nuty Tales Wedding & Corporate Gifting Desk mein aapka swagat hai! 🎁 Hum Kashmiri walnut wood, velvet trunks, aur custom foil-embossed boxes mein shuddh dry fruit hampers taiyaar karte hain (Starting ₹450 to ₹3,500+ per box). Minimum order 25 boxes hai. Kya aap hamara digital catalogue dekhna chahenge?'
          : 'Welcome to Nuty Tales Bespoke Gifting Desk! 🎁 We curate luxury dry fruit hampers, Kashmiri carved walnut boxes, and personalized velvet trunks for weddings and corporate celebrations (₹450 to ₹3,500+ per box, MOQ 25 boxes). View our collections: https://nutytales.com/gifting or reply with your expected box count and date!',
        detectedIntent: 'wedding_corporate_gifting',
        requiresHumanHandover: false,
      }
    }

    // 5. Match Bulk / Wholesale / B2B Queries ONLY with explicit >=10kg quantity and NO retail negation
    const qtyMatch = lower.match(/(\d+)\s*kg\b/)
    const qtyKg = qtyMatch ? Number(qtyMatch[1]) : 0
    const isBulkNegated = /\b(can'?t|cannot|not|no|don'?t|do not|small|home|family|daily|personal|1\s*kg|2\s*kg|500\s*g|250\s*g)\b/.test(lower)
    if (
      !isBulkNegated &&
      qtyKg >= 10 &&
      (lower.includes('wholesale') ||
        lower.includes('bulk') ||
        lower.includes('b2b') ||
        lower.includes('dealer') ||
        lower.includes('distributor') ||
        lower.includes('commercial'))
    ) {
      return {
        replyText: isHindi
          ? 'Nuty Tales B2B Wholesale Division: Hum direct farm-sourced California Almonds, Kashmiri Mamra Badam, Jumbo Makhana, aur W240 Cashews 10kg se 100+ kg batch mein supply karte hain with GST invoice aur FSSAI test certificate. B2B rates dekhne ke liye click karein: https://nutytales.com/b2b ya batayein kaun sa product chahiye.'
          : 'Nuty Tales B2B Wholesale Division supplies direct-sourced California Almonds, Kashmiri Mamra Badam, Jumbo 6 Suta Makhana, and Cashews in 10kg to 100+ kg tiers with verified GST billing and FSSAI certification (#22724441000048). Explore B2B pricing: https://nutytales.com/b2b or let me know the product & required quantity.',
        detectedIntent: 'wholesale_inquiry',
        requiresHumanHandover: false,
      }
    }

    // 6. Match Refund / Return / Cancellation Enquiries (Safety Boundary: No independent financial commits)
    if (
      lower.includes('refund') ||
      lower.includes('return') ||
      lower.includes('cancel') ||
      lower.includes('damaged') ||
      lower.includes('kharaab') ||
      lower.includes('paise wapas')
    ) {
      await WhatsAppDbService.updateConversationStatus(
        params.conversationId,
        'HUMAN_TAKEOVER',
        undefined,
        `Customer grievance / refund enquiry: "${raw}"`
      )

      return {
        replyText: isHindi
          ? 'Nuty Tales mein 100% Quality Guarantee hai! 🛡️ Agar packaging ya product mein koi samasya hai, to hamari Customer Support desk 48 ghante ke andar replacement ya refund process karti hai. Maine hamare senior support manager ko assign kar diya hai, wo aapse turant connect karenge.'
          : 'At Nuty Tales, we offer a 100% Freshness & Quality Guarantee. 🛡️ If there is any packaging damage or quality issue, our support team resolves it within 48 hours with an immediate replacement or refund. I have flagged your conversation to our senior support manager for priority review.',
        detectedIntent: 'refund_complaint',
        requiresHumanHandover: true,
        handoverReason: 'Refund / Return inquiry requires human desk review',
      }
    }

    // 7. Match COD / Cash on Delivery FIRST (includes dilvery/delivry typos + Partial COD option!)
    if (/\b(cod|cash on d[ie]l+i?v[ae]?ry|cash d[ie]l+i?v[ae]?ry)\b/i.test(lower)) {
      const codEnabled = process.env.COD_ENABLED === 'true'
      return {
        replyText: codEnabled
          ? isHindi
            ? 'Haan, COD available hai (eligible pincodes par). Order karne ke liye product ka naam ya 1/2 reply karein.'
            : 'Yes, Cash on Delivery is available on eligible pin codes. Reply with the product name or 1/2 to order.'
          : isHindi
            ? 'Abhi full COD available nahi hai — secure UPI/Card Razorpay link se pay karein, ya ₹199 advance Partial COD ke liye Agent reply karein.'
            : 'Full COD is not available right now — pay securely via UPI/Card Razorpay link, or reply Agent to request Partial COD (₹199 advance UPI, balance on delivery).',
        detectedIntent: 'cod_inquiry',
        requiresHumanHandover: false,
      }
    }

    // 7a. Match Location / "kaha se ho"
    if (/(kahan?\s*se\s*ho|\bwhere are you from\b|\blocation\b|\bdispatch from\b|\bwhich city\b)/i.test(lower)) {
      return {
        replyText: isHindi
          ? 'Hum Noida (Delhi-NCR) se fresh packed dry fruits aur dates poore India mein 2-5 business days mein dispatch karte hain. FSSAI #22724441000048.'
          : 'We dispatch fresh-packed dates and dry fruits from Noida (Delhi-NCR) across all of India in 2-5 business days. FSSAI #22724441000048.',
        detectedIntent: 'location_info',
        requiresHumanHandover: false,
      }
    }

    // 7b. Match Shipping / Delivery Timeline / Charges
    if (
      lower.includes('delivery') ||
      lower.includes('shipping') ||
      lower.includes('charge') ||
      lower.includes('kitne din') ||
      lower.includes('courier')
    ) {
      return {
        replyText: isHindi
          ? 'Delivery: 2-5 business days (Metro 2-3 din). ₹1,500+ aur 1kg Medjool par FREE delivery. Kaun sa product chahiye?'
          : 'Delivery: 2-5 business days (2-3 days metros). FREE delivery on ₹1,500+ and 1kg Medjool packs. Which product would you like?',
        detectedIntent: 'delivery_info',
        requiresHumanHandover: false,
      }
    }

    // 8. Match Payment Methods
    if (
      lower.includes('payment') ||
      lower.includes('pay') ||
      lower.includes('upi') ||
      lower.includes('card')
    ) {
      const codEnabled = process.env.COD_ENABLED === 'true'
      return {
        replyText: isHindi
          ? `UPI (GPay, PhonePe, Paytm), Card aur NetBanking Razorpay link se accepted hain.${codEnabled ? ' Eligible pincodes par COD bhi available hai.' : ' COD available nahi hai.'}`
          : `We accept UPI (GPay, PhonePe, Paytm), Cards & NetBanking via secure Razorpay link.${codEnabled ? ' COD is available on eligible pin codes.' : ' COD is not available.'}`,
        detectedIntent: 'payment_methods',
        requiresHumanHandover: false,
      }
    }

    // 8b. Objection: Discount / Price too high (no fake coupons or invented discounts!)
    if (/\b(discount|offer|coupon|expensive|mehnga|kam karo|best price|too high|costly)\b/i.test(lower)) {
      return {
        replyText: isHindi
          ? 'Hum Jordan Valley direct-origin fresh grade stock dete hain isliye price fixed aur genuine hai. Dono 1kg Royal Medjool packs par FREE delivery shamil hai: Normal 1kg ₹1,499 | XL Jumbo 1kg ₹1,899. Kaun sa pack order karein? Reply 1 ya 2.'
          : 'Our pricing reflects direct-origin quality and freshness with no inflated MRP. Both 1kg Royal Medjool packs include FREE delivery: Normal 1kg ₹1,499 | XL Jumbo 1kg ₹1,899. Which pack would you prefer? Reply 1 or 2.',
        detectedIntent: 'objection_price',
        requiresHumanHandover: false,
      }
    }

    // 8c. Objection: Authenticity / Lab Report / FSSAI (honest — never fabricate COA!)
    if (/\b(authentic|original|real|fake|asli|fssai|lab test|lab report|coa|certificate|fresh|expiry)\b/i.test(lower)) {
      return {
        replyText: isHindi
          ? 'NutyTales valid FSSAI registration (#22724441000048) ke saath authentic direct-origin dry fruits aur dates supply karta hai. Hum independent third-party COA/lab report claim nahi karte, par fresh batch packing details share kar sakte hain.'
          : 'NutyTales supplies authentic direct-origin dates and dry fruits under valid FSSAI registration (#22724441000048). We do not claim independent third-party COA lab reports, and we can share batch packing details honestly.',
        detectedIntent: 'objection_authenticity',
        requiresHumanHandover: false,
      }
    }

    // 8d. Product comparison (Ajwa vs Medjool / Normal vs XL)
    if (/\b(difference|compare|vs|better|farak)\b/i.test(lower) && /\b(ajwa|medjool|normal|xl|jumbo)\b/i.test(lower)) {
      return {
        replyText: /\bajwa\b/i.test(lower)
          ? isHindi
            ? 'Ajwa (Madinah) chhota, dark aur mild sweet hota hai. Royal Medjool (Jordan Valley) bada, fleshy aur rich caramel-sweet hota hai. Reply 1 (Normal ₹1,499) ya 2 (XL Jumbo ₹1,899).'
            : 'Ajwa (Madinah) is smaller, dark, and mildly sweet. Royal Medjool (Jordan Valley) is larger, plumper, and rich caramel-sweet. Reply 1 (Normal ₹1,499) or 2 (XL Jumbo ₹1,899).'
          : isHindi
          ? 'Dono Jordan Valley Royal Medjool hain — XL Jumbo (₹1,899/kg) bada size hai, Normal (₹1,499/kg) daily family use ke liye best value hai. Reply 1 ya 2.'
          : 'Both are Jordan Valley Royal Medjool — XL Jumbo (₹1,899/kg) is larger and plumper, while Normal (₹1,499/kg) is best value for daily use. Reply 1 or 2.',
        detectedIntent: 'product_comparison',
        requiresHumanHandover: false,
      }
    }

    // 9. Match Specific Products from Catalogue
    const matchedProduct = this.findMatchingProduct(lower)
    if (matchedProduct) {
      const priceFormatted = matchedProduct.retailPrice.toLocaleString('en-IN')
      const variantsText = matchedProduct.variants
        .map((v) => `${v.label}: ₹${v.retailPrice.toLocaleString('en-IN')}`)
        .join(' | ')

      const reply = isHindi
        ? `*${matchedProduct.name}*\n` +
          `Origin: ${matchedProduct.origin}\n` +
          `Grade: ${matchedProduct.grade}\n` +
          `Price: ₹${priceFormatted}/kg (Pack options: ${variantsText})\n\n` +
          `${matchedProduct.shortDesc}\n\n` +
          `Isse cart mein add karne ke liye *ADD ${matchedProduct.name.split(' ')[0]}* reply karein — no bulk order needed!`
        : `*${matchedProduct.name}*\n` +
          `📍 Origin: ${matchedProduct.origin}\n` +
          `⭐ Grade: ${matchedProduct.grade}\n` +
          `💰 Price: ₹${priceFormatted}/kg (Available in: ${variantsText})\n\n` +
          `No bulk order needed — order 250g, 500g, or 1kg right here on WhatsApp!\n` +
          `Reply *ADD ${matchedProduct.name.split(' ')[0]}* to add to cart and get your instant UPI payment link.`

      return {
        replyText: reply,
        detectedIntent: 'product_enquiry',
        suggestedProducts: [
          {
            id: matchedProduct.id,
            name: matchedProduct.name,
            price: matchedProduct.retailPrice,
            url: `https://nutytales.com/shop/${matchedProduct.slug}`,
          },
        ],
        requiresHumanHandover: false,
      }
    }

    // 2c. Ambiguous / mixed-word enquiry ("mishmash") — NEVER assume Medjool!
    if (/\bmish\s*mash\b/i.test(lower)) {
      return {
        replyText: isHindi
          ? 'Kya aapko Mixed Dry Fruits / Signature Assortment chahiye? Kripya product ka naam confirm karein (jaise Mix Dry Fruits, Badam, Kaju, Akhrot, Anjeer, Kishmish, ya Dates).'
          : 'Did you mean our Mixed Dry Fruits / Signature Assortment? Please confirm the product you are looking for (e.g. Mixed Dry Fruits, Almonds, Cashews, Walnuts, Anjeer, Raisins, or Dates).',
        detectedIntent: 'clarification_needed',
        requiresHumanHandover: false,
      }
    }

    // 10. General / Greeting / Fallback (NEVER assume an unclear message means Royal Medjool!)
    return {
      replyText: isHindi
        ? 'Namaste 🙏 Kripya batayein kaun sa product dekhna chahte hain?\n(Dates/Khajoor, Badam, Kaju, Akhrot, Anjeer, Kishmish, Makhana, Pista, ya Mixed Dry Fruits)'
        : 'Namaste 🙏 Which product are you looking for?\n(Dates/Medjool, Almonds, Cashews, Walnuts, Anjeer, Raisins, Makhana, Pistachios, or Mixed Dry Fruits)',
      detectedIntent: 'general_greeting',
      requiresHumanHandover: false,
    }
  }

  private static isHumanHandoverRequest(lower: string): boolean {
    return (
      lower === 'agent' ||
      lower === 'human' ||
      lower === 'support' ||
      lower === 'call me' ||
      lower === 'representative' ||
      lower.includes('agent') ||
      lower.includes('representative') ||
      lower.includes('talk to human') ||
      lower.includes('speak to human') ||
      lower.includes('speak with an agent') ||
      lower.includes('talk with an agent') ||
      lower.includes('baat karni hai') ||
      lower.includes('customer care')
    )
  }

  private static detectHindi(lower: string): boolean {
    if (/[\u0900-\u097F]/.test(lower)) return true
    const hindiWords = [
      'namaste', 'kya', 'kaise', 'bhaav', 'daam', 'shuddh',
      'kahan', 'kab', 'chahiye', 'bhejo', 'bejo', 'shaadi',
      'badam', 'akhrot', 'kesar', 'paise', 'kitna', 'nahi',
      'haan', 'mujhe', 'apna', 'milega', 'karna', 'kardo',
      'yahi', 'agar', 'hai', 'kaju', 'khajoor', 'khajur', 'kajur',
    ]
    return hindiWords.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))
  }

  private static findMatchingProduct(lower: string): Product | null {
    // Check dates FIRST (before "kaju" substring check so "kajur" never matches Cashews!)
    if (/\b(date|dates|khajoor|khajur|kajur|kajoor|medjool|ajwa|kalmi|mabroom|safawi|anbara|sukkari)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('medjool-dates-premium') || p.slug.includes('date')) || null
    }
    if (/\b(mix|mixed|mic|assorted|assortment|combo)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('mix') || p.slug.includes('assort') || p.name.toLowerCase().includes('mix')) || null
    }
    if (/\b(makhana|makana|fox ?nuts?|lotus ?seeds?)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.categorySlug === 'makhana') || null
    }
    if (lower.includes('mamra') || lower.includes('kashmiri badam')) {
      return PRODUCTS.find((p) => p.slug.includes('mamra')) || null
    }
    if (/\b(almonds?|badam|badaam)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('almonds') || p.categorySlug === 'almonds') || null
    }
    if (/\b(saffron|kesar|zafran|mongra)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('saffron') || p.categorySlug === 'saffron') || null
    }
    if (/\b(walnuts?|akhrot|akhrod|akrot|kagzi)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('walnut') || p.categorySlug === 'walnuts') || null
    }
    if (/\b(cashews?|kaju|kajo|kaaju|munthiri)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('cashew') || p.categorySlug === 'cashews') || null
    }
    if (/\b(figs?|anjeer|anjir|anjer)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('anjeer') || p.slug.includes('fig')) || null
    }
    if (/\b(raisins?|kishmish|kismis|kismish|munakka|kishmis)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.categorySlug === 'raisins' || p.slug.includes('raisin') || p.slug.includes('munakka')) || null
    }
    if (/\b(apricots?|khubani|khumani|jardalu)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.categorySlug === 'apricots' || p.slug.includes('apricot')) || null
    }
    if (/\b(chilgoza|pine ?nuts?)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('chilgoza') || p.slug.includes('pine')) || null
    }
    if (/\b(cranberr(?:y|ies)|blueberr(?:y|ies)|berr(?:y|ies))\b/.test(lower)) {
      return PRODUCTS.find((p) => p.categorySlug === 'berries' || p.slug.includes('berr')) || null
    }
    if (/\b(chia|pumpkin|flax|seeds?)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.categorySlug === 'seeds' || p.slug.includes('seed')) || null
    }
    if (/\b(honey|shehed|shahad|acacia)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('honey')) || null
    }
    if (/\b(pistachios?|pista|pishta)\b/.test(lower)) {
      return PRODUCTS.find((p) => p.slug.includes('pista') || p.slug.includes('pistachio')) || null
    }
    return null
  }

  /**
   * Records incoming message into AI session context ledger and checks escalation triggers
   * without sending an outbound reply (used when auto-reply is disabled).
   */
  static async recordInboundContext(params: {
    contactId: string
    conversationId: string
    incomingText: string
    customerPhone: string
    customerName?: string
  }): Promise<{
    detectedIntent: string
    requiresHumanHandover: boolean
    language: 'en' | 'hi'
  }> {
    const raw = (params.incomingText || '').trim()
    const lower = raw.toLowerCase()
    const isEscalation = this.isHumanHandoverRequest(lower)
    const language = this.detectHindi(lower) ? 'hi' : 'en'

    let detectedIntent = 'general_enquiry'
    if (isEscalation) {
      detectedIntent = 'human_handover'
    } else if (raw.match(/NT-ORD-[A-Za-z0-9\-]+/i) || lower.includes('order') || lower.includes('track')) {
      detectedIntent = 'order_status'
    } else if (lower.includes('wedding') || lower.includes('hamper') || lower.includes('gifting')) {
      detectedIntent = 'wedding_hamper'
    } else if (lower.includes('bulk') || lower.includes('wholesale') || lower.includes('b2b')) {
      detectedIntent = 'bulk_rfq'
    } else if (lower.includes('complaint') || lower.includes('damaged') || lower.includes('issue')) {
      detectedIntent = 'complaint'
    } else if (this.findMatchingProduct(lower)) {
      detectedIntent = 'product_enquiry'
    }

    if (isEscalation) {
      await WhatsAppDbService.updateConversationStatus(
        params.conversationId,
        'HUMAN_TAKEOVER',
        undefined,
        `Customer requested human support: "${raw}"`
      )
    }

    const admin = getSupabaseAdmin()
    if (admin) {
      try {
        const { data: existingSession } = await admin
          .from('whatsapp_ai_sessions')
          .select('*')
          .eq('conversation_id', params.conversationId)
          .maybeSingle()

        const now = new Date().toISOString()
        const newEntry = {
          role: 'user',
          content: raw,
          timestamp: now,
        }

        if (existingSession) {
          const currentWindow = Array.isArray(existingSession.context_window)
            ? existingSession.context_window
            : []
          const updatedWindow = [...currentWindow.slice(-9), newEntry]

          await admin
            .from('whatsapp_ai_sessions')
            .update({
              context_window: updatedWindow,
              detected_intent: detectedIntent,
              language,
              turn_count: (existingSession.turn_count || 0) + 1,
              escalated_to_human: isEscalation || Boolean(existingSession.escalated_to_human),
              last_interaction_at: now,
              updated_at: now,
            })
            .eq('id', existingSession.id)
        } else {
          await admin.from('whatsapp_ai_sessions').insert({
            conversation_id: params.conversationId,
            contact_id: params.contactId,
            context_window: [newEntry],
            detected_intent: detectedIntent,
            language,
            turn_count: 1,
            escalated_to_human: isEscalation,
            last_interaction_at: now,
            created_at: now,
            updated_at: now,
          })
        }
      } catch (err) {
        console.warn('[NutyTalesAiAssistant] Session recording fallback:', err)
      }
    }

    return {
      detectedIntent,
      requiresHumanHandover: isEscalation,
      language,
    }
  }
}
