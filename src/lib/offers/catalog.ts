import type { Offer } from './types';
import { nowIso } from '../util';

// ---------------------------------------------------------------------------
// Offer catalogue.
//
// These are Vibe's OWN promotions — funded by Vibe, so we can state their terms
// truthfully. They are seeded here and editable from the admin dashboard.
//
// Deliberately absent: any merchant or bank coupon we have not verified. Vibe
// will not claim "use YOURVIBE at Myntra" unless a real agreement exists and an
// operator has configured it with the correct merchant scope.
// ---------------------------------------------------------------------------

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString();

export const SEED_OFFERS: Offer[] = [
  {
    id: 'vibe-first-order',
    title: 'Get Flat ₹300 OFF on your first order',
    description: 'Our welcome offer. Applies to your first purchase made through Vibe.',
    code: 'YOURVIBE',
    kind: 'first_order',
    provider: 'vibe',
    discountValue: 300,
    minimumOrderValue: 1499,
    audience: 'new_users',
    perUserLimit: 1,
    expiresAt: inDays(21),
    terms: 'Valid on your first order placed via Vibe. Minimum order value ₹1,499. One redemption per user.',
    campaign: 'Vibe First Order',
    sponsored: false,
    isActive: true,
    createdAt: nowIso(),
  },
  {
    id: 'vibe-beauty-15',
    title: '15% OFF on selected beauty brands',
    description: 'Applies to skincare and beauty products from participating D2C brands.',
    code: 'BEAUTY15',
    kind: 'category',
    provider: 'vibe',
    discountValue: 15,
    maxDiscount: 400,
    applicableCategories: ['beauty', 'skincare'],
    merchantIds: ['shopify_d2c'],
    audience: 'all',
    expiresAt: inDays(14),
    terms: 'Applies to eligible beauty products from participating D2C storefronts. Capped at ₹400.',
    campaign: 'Beauty Push',
    sponsored: false,
    isActive: true,
    createdAt: nowIso(),
  },
  {
    id: 'vibe-fashion-returning',
    title: 'Extra ₹250 OFF on fashion',
    description: 'For shoppers coming back to Vibe for their next fashion edit.',
    code: 'VIBEFASHION',
    kind: 'category',
    provider: 'vibe',
    discountValue: 10,
    maxDiscount: 250,
    applicableCategories: ['fashion', 'top', 'bottom', 'dress', 'outerwear', 'footwear'],
    audience: 'returning_users',
    minimumOrderValue: 1999,
    expiresAt: inDays(30),
    terms: 'Applies to fashion categories on orders above ₹1,999. Capped at ₹250.',
    campaign: 'Fashion Retention',
    isActive: true,
    createdAt: nowIso(),
  },
];

/**
 * A worked example of a MERCHANT-funded promotion.
 *
 * It is inactive by default because Vibe has no verified agreement with any
 * merchant in this MVP. An operator with a real partnership activates it from
 * the admin dashboard; until then, nothing is shown to users. This is what
 * "never claim a coupon works somewhere unless it is configured and verified"
 * looks like in practice.
 */
export const EXAMPLE_UNVERIFIED_OFFERS: Offer[] = [
  {
    id: 'example-merchant-free-shipping',
    title: 'Free shipping on orders above ₹999',
    kind: 'free_shipping',
    provider: 'merchant',
    minimumOrderValue: 999,
    merchantIds: ['shopify_d2c'],
    terms: 'Example only. Activate from the admin dashboard once verified with the merchant.',
    campaign: 'Example — inactive',
    isActive: false,
    createdAt: nowIso(),
  },
];

export function defaultOffers(): Offer[] {
  return [...SEED_OFFERS, ...EXAMPLE_UNVERIFIED_OFFERS].map((o) => ({ ...o }));
}
