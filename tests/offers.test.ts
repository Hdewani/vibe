import { describe, expect, it } from 'vitest';
import { applyOffer, bestOfferFor, computeDiscount, evaluateOffer, expiryLabel, isUrgent } from '../src/lib/offers/eligibility';
import { offersForProduct, selectOffer } from '../src/lib/offers/select';
import type { Offer, UserOfferState } from '../src/lib/offers/types';
import { buildBuyingOptions, compareProducts, markBest } from '../src/lib/buying';
import { heuristicIntent } from '../src/lib/intent/heuristic';
import { scoreProduct } from '../src/lib/rank/score';
import { trustScore } from '../src/lib/rank/trust';
import { makeProduct } from './helpers';

const newUser: UserOfferState = { userId: 'u1', isNewUser: true, firstOrderOfferRedeemed: false, redemptions: {} };
const returningUser: UserOfferState = { userId: 'u2', isNewUser: false, firstOrderOfferRedeemed: true, redemptions: {} };

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString();

const firstOrder: Offer = {
  id: 'first',
  title: 'Flat ₹300 OFF your first order',
  code: 'YOURVIBE',
  kind: 'first_order',
  provider: 'vibe',
  discountValue: 300,
  minimumOrderValue: 1499,
  audience: 'new_users',
  perUserLimit: 1,
  isActive: true,
};

const beauty: Offer = {
  id: 'beauty',
  title: '15% OFF beauty',
  code: 'BEAUTY15',
  kind: 'category',
  provider: 'vibe',
  discountValue: 15,
  maxDiscount: 400,
  applicableCategories: ['beauty'],
  isActive: true,
};

describe('discount computation', () => {
  it('computes flat and percentage discounts', () => {
    expect(computeDiscount(firstOrder, 2000)).toBe(300);
    expect(computeDiscount(beauty, 1000)).toBe(150);
  });

  it('caps a percentage discount', () => {
    expect(computeDiscount(beauty, 10000)).toBe(400);
  });

  it('never discounts below zero', () => {
    expect(computeDiscount({ ...firstOrder, discountValue: 5000 }, 900)).toBe(900);
  });

  it('refuses to invent a value for free shipping', () => {
    expect(computeDiscount({ ...firstOrder, kind: 'free_shipping', discountValue: undefined }, 2000)).toBeUndefined();
  });

  it('refuses to guess an uncapped bank offer', () => {
    const bank: Offer = { id: 'b', title: '10% with cards', kind: 'bank_offer', provider: 'bank', discountValue: 10, isActive: true };
    expect(computeDiscount(bank, 2000)).toBeUndefined();
    expect(computeDiscount({ ...bank, maxDiscount: 500 }, 2000)).toBe(200);
  });
});

describe('eligibility engine', () => {
  it('accepts an eligible new user above the minimum order', () => {
    const e = evaluateOffer(firstOrder, { user: newUser, price: 2000 });
    expect(e.eligible).toBe(true);
    expect(e.effectiveDiscount).toBe(300);
  });

  it('rejects below the minimum order and says why', () => {
    const e = evaluateOffer(firstOrder, { user: newUser, price: 999 });
    expect(e.eligible).toBe(false);
    expect(e.reason).toMatch(/minimum order/i);
  });

  it('refuses to confirm a minimum spend when the price is unknown', () => {
    expect(evaluateOffer(firstOrder, { user: newUser }).eligible).toBe(false);
  });

  it('stops offering a first-order deal once it has been redeemed', () => {
    const e = evaluateOffer(firstOrder, { user: returningUser, price: 3000 });
    expect(e.eligible).toBe(false);
    expect(e.reason).toMatch(/already redeemed|new users/i);
  });

  it('honours per-user redemption limits', () => {
    const used: UserOfferState = { ...newUser, redemptions: { first: 1 } };
    expect(evaluateOffer(firstOrder, { user: used, price: 3000 }).eligible).toBe(false);
  });

  it('respects validity windows', () => {
    expect(evaluateOffer({ ...beauty, expiresAt: inDays(-1) }, { user: newUser, price: 1000 }).eligible).toBe(false);
    expect(evaluateOffer({ ...beauty, startAt: inDays(3) }, { user: newUser, price: 1000 }).eligible).toBe(false);
  });

  it('scopes by category, merchant and brand', () => {
    expect(evaluateOffer(beauty, { user: newUser, price: 1000, category: 'beauty' }).eligible).toBe(true);
    expect(evaluateOffer(beauty, { user: newUser, price: 1000, category: 'outerwear' }).eligible).toBe(false);

    const myntraOnly: Offer = { ...beauty, applicableCategories: undefined, merchantIds: ['myntra'] };
    expect(evaluateOffer(myntraOnly, { user: newUser, price: 1000, source: 'myntra' }).eligible).toBe(true);
    expect(evaluateOffer(myntraOnly, { user: newUser, price: 1000, source: 'shopify_d2c' }).eligible).toBe(false);
  });

  it('lets exclusions override inclusions', () => {
    const withExclusion: Offer = { ...beauty, excludedBrands: ['SUGAR'] };
    expect(evaluateOffer(withExclusion, { user: newUser, price: 1000, category: 'beauty', brand: 'SUGAR Cosmetics' }).eligible).toBe(false);
  });

  it('never applies an inactive offer', () => {
    expect(evaluateOffer({ ...beauty, isActive: false }, { user: newUser, price: 1000, category: 'beauty' }).eligible).toBe(false);
  });
});

describe('effective price', () => {
  it('applies the single best offer rather than stacking them', () => {
    const best = bestOfferFor([firstOrder, beauty], 2000, { user: newUser, category: 'beauty' })!;
    expect(best.effectivePrice).toBe(1700); // ₹300 flat beats 15% of ₹2,000
    expect(best.offer.id).toBe('first');
  });

  it('leaves the price untouched when nothing applies', () => {
    const applied = applyOffer(firstOrder, 900, { user: newUser });
    expect(applied.effectivePrice).toBe(900);
    expect(applied.eligibility.eligible).toBe(false);
  });
});

describe('expiry messaging', () => {
  it('only claims urgency when a real expiry is near', () => {
    expect(isUrgent({ ...beauty, expiresAt: inDays(1) })).toBe(true);
    expect(isUrgent({ ...beauty, expiresAt: inDays(20) })).toBe(false);
    expect(isUrgent(beauty)).toBe(false);
  });

  it('shows no expiry label when the offer has no expiry', () => {
    expect(expiryLabel(beauty)).toBeNull();
    expect(expiryLabel({ ...beauty, expiresAt: inDays(1) })).toBe('Ends tomorrow');
  });
});

describe('offer personalisation', () => {
  it('shows the welcome offer to a new user', () => {
    const picked = selectOffer([firstOrder, beauty], { user: newUser, slot: 'homepage' });
    expect(picked?.id).toBe('first');
  });

  it('does not keep pushing the first-order offer after redemption', () => {
    const picked = selectOffer([firstOrder], { user: returningUser, slot: 'homepage' });
    expect(picked).toBeNull();
  });

  it('switches to a category offer when the intent is beauty', () => {
    const intent = heuristicIntent('Find skincare for oily skin under ₹2,500');
    const picked = selectOffer([beauty], { user: returningUser, intent, slot: 'results' });
    expect(picked?.id).toBe('beauty');
  });

  it('shows nothing rather than an irrelevant coupon', () => {
    const intent = heuristicIntent('running shoes under ₹6,000');
    expect(selectOffer([beauty], { user: returningUser, intent, slot: 'results' })).toBeNull();
  });

  it('only attaches offers to products they actually apply to', () => {
    const serum = makeProduct({ id: 's', slot: 'beauty', category: 'beauty', price: 1200 });
    const jacket = makeProduct({ id: 'j', slot: 'outerwear', category: 'outerwear', price: 1200 });
    expect(offersForProduct([beauty], { ...serum, category: 'beauty' }, newUser)).toHaveLength(1);
    expect(offersForProduct([beauty], { ...jacket, category: 'outerwear' }, newUser)).toHaveLength(0);
  });
});

describe('where should I buy', () => {
  const intent = heuristicIntent('women puffer jacket under ₹3,000');

  const withOptions = () => {
    const base = makeProduct({
      id: 'brand',
      title: 'Women Lightweight Puffer Jacket',
      source: 'shopify_d2c',
      sourceLabel: 'Brand Website',
      price: 2299,
      availability: 'in_stock',
      deliveryEstimate: 'Ships in ~5 days',
      returnPolicy: '7-day returns',
      dataOrigin: 'merchant_api',
    });
    const myntra = makeProduct({
      id: 'myntra',
      title: 'Women Lightweight Puffer Jacket',
      source: 'myntra',
      sourceLabel: 'Myntra',
      price: 2199,
      availability: 'unknown',
      dataOrigin: 'search_api',
      productUrl: 'https://myntra.com/p/1',
    });
    base.trust = trustScore(base);
    myntra.trust = trustScore(myntra);
    base.match = scoreProduct(base, { intent });
    myntra.match = scoreProduct(myntra, { intent });
    base.alsoAvailableAtProducts = [myntra];
    return base;
  };

  it('builds one row per merchant with the facts that exist', () => {
    const options = buildBuyingOptions(withOptions(), [], newUser);
    expect(options).toHaveLength(2);
    const brand = options.find((o) => o.sourceLabel === 'Brand Website')!;
    expect(brand.deliveryEstimate).toBe('Ships in ~5 days');
    expect(brand.returnPolicy).toBe('7-day returns');

    // Myntra published neither, so those stay undefined rather than guessed.
    const myntra = options.find((o) => o.sourceLabel === 'Myntra')!;
    expect(myntra.deliveryEstimate).toBeUndefined();
    expect(myntra.returnPolicy).toBeUndefined();
  });

  it('lets a verified offer beat a cheaper listing elsewhere', () => {
    const brandOffer: Offer = {
      id: 'brand300',
      title: '₹300 OFF at the brand site',
      code: 'YOURVIBE',
      kind: 'flat_discount',
      provider: 'vibe',
      discountValue: 300,
      merchantIds: ['shopify_d2c'],
      isActive: true,
    };
    const options = buildBuyingOptions(withOptions(), [brandOffer], newUser);
    const brand = options.find((o) => o.sourceLabel === 'Brand Website')!;
    const myntra = options.find((o) => o.sourceLabel === 'Myntra')!;

    expect(brand.effectivePrice).toBe(1999);
    expect(myntra.effectivePrice).toBe(2199);
    expect(brand.isBest).toBe(true);
    expect(brand.bestReason).toMatch(/YOURVIBE|1,999/);
  });

  it('does not apply a merchant-scoped coupon at the wrong merchant', () => {
    const brandOnly: Offer = {
      id: 'brandonly', title: 'Brand only', code: 'BRAND', kind: 'flat_discount', provider: 'vibe',
      discountValue: 300, merchantIds: ['shopify_d2c'], isActive: true,
    };
    const options = buildBuyingOptions(withOptions(), [brandOnly], newUser);
    expect(options.find((o) => o.sourceLabel === 'Myntra')!.bestOffer).toBeUndefined();
  });

  it('never recommends an out-of-stock option', () => {
    const options = markBest([
      { ...baseOption(), productId: 'a', sourceLabel: 'Cheap but gone', price: 900, effectivePrice: 900, availability: 'out_of_stock' },
      { ...baseOption(), productId: 'b', sourceLabel: 'In stock', price: 1200, effectivePrice: 1200, availability: 'in_stock' },
    ]);
    expect(options.find((o) => o.isBest)!.sourceLabel).toBe('In stock');
  });
});

function baseOption() {
  return {
    productId: 'x',
    sourceId: 's',
    sourceLabel: 'S',
    productUrl: 'https://example.com/p',
    price: 1000,
    currency: 'INR',
    trust: { score: 8, factors: [], signalCount: 4 },
    matchScore: 90,
    effectivePrice: 1000,
    effectivePriceConfirmed: true,
    dataOrigin: 'merchant_api' as const,
    lastCheckedAt: new Date().toISOString(),
  };
}

describe('product comparison', () => {
  const intent = heuristicIntent('women jacket under ₹3,000');

  const build = (id: string, price: number, score: number) => {
    const p = makeProduct({ id, title: `Jacket ${id}`, price });
    p.match = { ...scoreProduct(p, { intent }), score };
    p.trust = trustScore(p);
    p.buyingOptions = buildBuyingOptions(p, [], newUser);
    return p;
  };

  it('produces a full comparison grid', () => {
    const result = compareProducts([build('a', 2499, 91), build('b', 2299, 94)]);
    const labels = result.rows.map((r) => r.label);
    expect(labels).toEqual(expect.arrayContaining(['Listed price', 'Offer', 'Effective price', 'Vibe Match', 'Delivery', 'Returns']));
    expect(result.rows.every((r) => r.values.length === 2)).toBe(true);
  });

  it('picks the highest match and explains why', () => {
    const result = compareProducts([build('a', 2499, 91), build('b', 2299, 94)]);
    expect(result.winnerId).toBe('b');
    expect(result.winnerReason).toMatch(/94%/);
  });

  it('breaks a near-tie on effective price', () => {
    const result = compareProducts([build('a', 2499, 92), build('b', 1999, 91)]);
    expect(result.winnerId).toBe('b');
  });

  it('says "Not published" instead of guessing missing facts', () => {
    const result = compareProducts([build('a', 2499, 91), build('b', 2299, 94)]);
    const delivery = result.rows.find((r) => r.label === 'Delivery')!;
    expect(delivery.values.every((v) => v === 'Not published')).toBe(true);
  });
});
