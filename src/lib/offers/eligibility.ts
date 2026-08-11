import type { AppliedOffer, Offer, OfferContext, OfferEligibility } from './types';

// ---------------------------------------------------------------------------
// Offer eligibility engine.
//
// A coupon is never "applied to everything". Each rule is checked explicitly
// and a failure returns a specific reason, so the admin dashboard can show why
// a campaign is not firing instead of leaving marketers guessing.
// ---------------------------------------------------------------------------

const lower = (s: string | undefined) => (s ?? '').toLowerCase();

function matchesAny(value: string | undefined, list: string[] | undefined): boolean {
  if (!list || !list.length) return true; // unrestricted
  if (!value) return false;
  const v = lower(value);
  return list.some((entry) => v.includes(lower(entry)) || lower(entry).includes(v));
}

function excludedBy(value: string | undefined, list: string[] | undefined): boolean {
  if (!list || !list.length || !value) return false;
  const v = lower(value);
  return list.some((entry) => v.includes(lower(entry)));
}

/** ₹ saving for an offer at a given price, or undefined when incomputable. */
export function computeDiscount(offer: Offer, price: number | undefined): number | undefined {
  if (offer.kind === 'free_shipping') return undefined; // real value is unknown
  if (offer.kind === 'bank_offer') {
    // Bank offers depend on the card used at the merchant's checkout. We only
    // compute a figure when the promotion states a concrete percentage AND cap.
    if (offer.discountValue === undefined || price === undefined) return undefined;
    const raw = (price * offer.discountValue) / 100;
    return offer.maxDiscount !== undefined ? Math.min(raw, offer.maxDiscount) : undefined;
  }
  if (offer.discountValue === undefined) return undefined;

  if (offer.kind === 'percentage_discount' || offer.kind === 'category' || offer.kind === 'brand') {
    if (price === undefined) return undefined;
    const raw = (price * offer.discountValue) / 100;
    const capped = offer.maxDiscount !== undefined ? Math.min(raw, offer.maxDiscount) : raw;
    return Math.round(Math.min(capped, price));
  }
  // flat_discount | first_order | minimum_order
  const flat = offer.discountValue;
  return price === undefined ? flat : Math.round(Math.min(flat, price));
}

export function evaluateOffer(offer: Offer, ctx: OfferContext): OfferEligibility {
  if (!offer.isActive) return { eligible: false, reason: 'Offer is not active' };

  const now = Date.now();
  if (offer.startAt && Date.parse(offer.startAt) > now) {
    return { eligible: false, reason: 'Offer has not started yet' };
  }
  if (offer.expiresAt && Date.parse(offer.expiresAt) < now) {
    return { eligible: false, reason: 'Offer has expired' };
  }

  // --- Audience -----------------------------------------------------------
  if (offer.audience === 'new_users' && !ctx.user.isNewUser) {
    return { eligible: false, reason: 'Only available to new users' };
  }
  if (offer.audience === 'returning_users' && ctx.user.isNewUser) {
    return { eligible: false, reason: 'Only available to returning users' };
  }
  if (offer.kind === 'first_order' && ctx.user.firstOrderOfferRedeemed) {
    return { eligible: false, reason: 'First-order offer already redeemed' };
  }
  const used = ctx.user.redemptions[offer.id] ?? 0;
  if (offer.perUserLimit !== undefined && used >= offer.perUserLimit) {
    return { eligible: false, reason: 'Redemption limit reached' };
  }

  // --- Exclusions win over inclusions --------------------------------------
  if (excludedBy(ctx.brand, offer.excludedBrands)) {
    return { eligible: false, reason: 'Brand is excluded from this offer' };
  }
  if (excludedBy(ctx.category, offer.excludedCategories)) {
    return { eligible: false, reason: 'Category is excluded from this offer' };
  }

  // --- Merchant / brand / category / product scoping -----------------------
  if (!matchesAny(ctx.source, offer.merchantIds)) {
    return { eligible: false, reason: 'Not valid at this merchant' };
  }
  if (!matchesAny(ctx.brand, offer.brandIds)) {
    return { eligible: false, reason: 'Not valid for this brand' };
  }
  if (offer.applicableCategories?.length && !matchesAny(ctx.category ?? ctx.domain, offer.applicableCategories)) {
    return { eligible: false, reason: 'Not valid for this category' };
  }
  if (offer.applicableProducts?.length && (!ctx.productId || !offer.applicableProducts.includes(ctx.productId))) {
    return { eligible: false, reason: 'Not valid for this product' };
  }

  // --- Minimum order --------------------------------------------------------
  if (offer.minimumOrderValue !== undefined) {
    if (ctx.price === undefined) {
      // We cannot confirm the threshold is met, so we do not claim it is.
      return { eligible: false, reason: 'Order value unknown — cannot confirm minimum spend' };
    }
    if (ctx.price < offer.minimumOrderValue) {
      return { eligible: false, reason: `Minimum order of ₹${offer.minimumOrderValue.toLocaleString('en-IN')} not met` };
    }
  }

  return { eligible: true, effectiveDiscount: computeDiscount(offer, ctx.price) };
}

/** Resolves an offer against a price, ready for rendering. */
export function applyOffer(offer: Offer, price: number, ctx: OfferContext): AppliedOffer {
  const eligibility = evaluateOffer(offer, { ...ctx, price });
  const discount = eligibility.eligible ? eligibility.effectiveDiscount ?? 0 : 0;
  return {
    offer,
    eligibility,
    effectivePrice: Math.max(0, price - discount),
  };
}

/**
 * Best effective price for a product across all offers.
 * Offers are not stacked — real coupons rarely combine, and assuming they do
 * would show the user a price they cannot actually get.
 */
export function bestOfferFor(offers: Offer[], price: number, ctx: OfferContext): AppliedOffer | null {
  const applied = offers
    .map((o) => applyOffer(o, price, ctx))
    .filter((a) => a.eligibility.eligible && a.effectivePrice < price);
  if (!applied.length) return null;
  return applied.reduce((best, a) => (a.effectivePrice < best.effectivePrice ? a : best));
}

/** Offers that are eligible but carry no computable ₹ value (e.g. free shipping). */
export function nonPricedOffers(offers: Offer[], ctx: OfferContext): Offer[] {
  return offers.filter((o) => {
    const e = evaluateOffer(o, ctx);
    return e.eligible && e.effectiveDiscount === undefined;
  });
}

export function expiryLabel(offer: Offer): string | null {
  if (!offer.expiresAt) return null;
  const ms = Date.parse(offer.expiresAt) - Date.now();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const days = Math.floor(ms / 86400000);
  if (days === 0) return 'Ends today';
  if (days === 1) return 'Ends tomorrow';
  if (days <= 7) return `Ends in ${days} days`;
  return `Ends ${new Date(offer.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}`;
}

/** True only when a genuine, near-term expiry exists. No fake countdowns. */
export function isUrgent(offer: Offer): boolean {
  if (!offer.expiresAt) return false;
  const ms = Date.parse(offer.expiresAt) - Date.now();
  return ms > 0 && ms < 2 * 86400000;
}

export const PROVIDER_LABEL: Record<Offer['provider'], string> = {
  vibe: 'Vibe offer',
  merchant: 'Merchant offer',
  bank: 'Bank offer',
  affiliate: 'Affiliate promotion',
};
