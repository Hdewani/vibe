import type { ShoppingIntent } from '../types';
import { evaluateOffer } from './eligibility';
import type { Offer, OfferContext, UserOfferState } from './types';

// ---------------------------------------------------------------------------
// Offer personalisation.
//
// Picks the single most relevant offer for a moment in the journey, rather than
// papering every surface with coupons. The product principle is
// Intent → Products → Compare → Decision → Offer, so this runs LAST and never
// influences which products are shown or how they are ranked.
// ---------------------------------------------------------------------------

export type OfferSlot = 'homepage' | 'results' | 'product' | 'wishlist' | 'compare';

type Scored = { offer: Offer; score: number };

function relevanceScore(offer: Offer, intent: ShoppingIntent | undefined, user: UserOfferState, slot: OfferSlot): number {
  let score = 0;

  // A brand-new shopper should meet the welcome offer first.
  if (user.isNewUser && offer.kind === 'first_order') score += 60;
  if (!user.isNewUser && offer.kind === 'first_order') score -= 100;

  // Category / intent alignment is the strongest contextual signal.
  if (intent && offer.applicableCategories?.length) {
    const haystack = [intent.domain, intent.category ?? '', ...intent.slots.map((s) => s.slot)]
      .join(' ')
      .toLowerCase();
    const hit = offer.applicableCategories.some((c) => haystack.includes(c.toLowerCase()));
    score += hit ? 40 : -30;
  }

  // Vibe's own offers are the ones we can speak for with confidence.
  if (offer.provider === 'vibe') score += 12;
  if (offer.provider === 'bank') score -= 6; // conditional on the user's card

  // Prefer offers the shopper can actually reach at this budget.
  const budget = intent?.budgetPerOutfit ?? intent?.budgetPerItem ?? intent?.budgetTotal;
  if (offer.minimumOrderValue && budget) {
    score += budget >= offer.minimumOrderValue ? 10 : -25;
  }

  // Higher value is more useful, with diminishing returns.
  if (offer.discountValue) score += Math.min(15, Math.log10(offer.discountValue + 1) * 8);

  // Nudge genuinely-expiring offers up, but only real ones.
  if (offer.expiresAt) {
    const days = (Date.parse(offer.expiresAt) - Date.now()) / 86400000;
    if (days > 0 && days < 3) score += 8;
  }

  // The homepage is for broad welcome messaging, not niche category coupons.
  if (slot === 'homepage' && offer.applicableCategories?.length) score -= 10;

  return score;
}

/** All offers a user could currently use, regardless of product. */
export function eligibleOffers(offers: Offer[], user: UserOfferState, intent?: ShoppingIntent): Offer[] {
  const ctx: OfferContext = { user, domain: intent?.domain };
  return offers.filter((o) => {
    const e = evaluateOffer(o, ctx);
    // A minimum-order rule cannot be judged without a price; still worth
    // surfacing as an available offer, with its threshold shown.
    return e.eligible || e.reason?.startsWith('Order value unknown');
  });
}

export function selectOffer(
  offers: Offer[],
  opts: { user: UserOfferState; intent?: ShoppingIntent; slot: OfferSlot },
): Offer | null {
  const candidates = eligibleOffers(offers, opts.user, opts.intent);
  if (!candidates.length) return null;

  const scored: Scored[] = candidates.map((offer) => ({
    offer,
    score: relevanceScore(offer, opts.intent, opts.user, opts.slot),
  }));
  scored.sort((a, b) => b.score - a.score);

  // Below zero means nothing here is genuinely relevant — show nothing rather
  // than filling the slot for the sake of it.
  return scored[0].score > 0 ? scored[0].offer : null;
}

/** Offers relevant to one product, best-value first. */
export function offersForProduct(
  offers: Offer[],
  product: { price: number; source: string; brand?: string; category?: string; slot?: string; id: string },
  user: UserOfferState,
): Offer[] {
  const ctx: OfferContext = {
    user,
    price: product.price,
    source: product.source,
    brand: product.brand,
    category: product.category ?? product.slot,
    productId: product.id,
  };
  return offers.filter((o) => evaluateOffer(o, ctx).eligible);
}
