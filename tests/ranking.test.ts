import { beforeEach, describe, expect, it } from 'vitest';
import { heuristicIntent } from '../src/lib/intent/heuristic';
import { budgetFitScore, garmentWarmth, scoreProduct, weatherFitScore } from '../src/lib/rank/score';
import { trustScore } from '../src/lib/rank/trust';
import { applySponsoredPlacement, setSponsoredListings, tagSponsored, __resetSponsored } from '../src/lib/rank/sponsored';
import { composeOutfits } from '../src/lib/outfit/compose';
import { DEFAULT_WEIGHTS, normalizeWeights } from '../src/lib/config';
import { makeProduct } from './helpers';

const SWISS = heuristicIntent("Switzerland trip in October, 3 stylish outfits for a woman, size M, under ₹3,000 per outfit");

describe('score weights', () => {
  it('the defaults match the published Vibe Match model and sum to 1', () => {
    expect(DEFAULT_WEIGHTS.intentMatch).toBe(0.3);
    expect(DEFAULT_WEIGHTS.budgetFit).toBe(0.2);
    const total = Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it('re-normalises custom weights', () => {
    const w = normalizeWeights({ weatherFit: 0.9 });
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    expect(w.weatherFit).toBeGreaterThan(DEFAULT_WEIGHTS.weatherFit);
  });
});

describe('budget fit', () => {
  it('scores zero far above the ceiling and high just under it', () => {
    const intent = heuristicIntent('running shoes under ₹6,000');
    expect(budgetFitScore(makeProduct({ price: 12000 }), intent)).toBe(0);
    expect(budgetFitScore(makeProduct({ price: 4500 }), intent)).toBeGreaterThan(0.8);
  });

  it('is neutral, not generous, when no budget was stated', () => {
    const intent = heuristicIntent('white sneakers');
    expect(budgetFitScore(makeProduct({ price: 25000 }), intent)).toBeCloseTo(0.6, 5);
  });
});

describe('weather fit', () => {
  it('reads garment warmth deterministically', () => {
    expect(garmentWarmth('Lightweight Puffer Jacket')!).toBeGreaterThan(0.9);
    expect(garmentWarmth('Linen Sleeveless Top')!).toBeLessThan(0.3);
  });

  it('prefers warm layers for a cool autumn destination', () => {
    const sweater = makeProduct({ title: 'Merino Wool Knit Sweater' });
    const tank = makeProduct({ title: 'Linen Sleeveless Tank Top' });
    expect(weatherFitScore(sweater, SWISS)).toBeGreaterThan(weatherFitScore(tank, SWISS));
  });

  it('prefers breathable pieces for hot, humid trips', () => {
    const goa = heuristicIntent('outfits for Goa in May under ₹2,000 each');
    const linen = makeProduct({ title: 'Linen Cotton Breathable Shirt' });
    const puffer = makeProduct({ title: 'Quilted Down Puffer Jacket' });
    expect(weatherFitScore(linen, goa)).toBeGreaterThan(weatherFitScore(puffer, goa));
  });
});

describe('overall Vibe Match', () => {
  it('ranks an on-brief product above an off-brief one', () => {
    const good = makeProduct({ title: 'Women Lightweight Puffer Jacket', price: 1499, slot: 'outerwear', foundForSpec: SWISS.slots[0].id });
    const bad = makeProduct({ title: 'Men Linen Beach Shorts', price: 2999, slot: 'bottom' });
    expect(scoreProduct(good, { intent: SWISS }).score).toBeGreaterThan(scoreProduct(bad, { intent: SWISS }).score);
  });

  it('is deterministic — the same inputs always give the same score', () => {
    const p = makeProduct({ title: 'Women Knit Sweater' });
    expect(scoreProduct(p, { intent: SWISS }).score).toBe(scoreProduct(p, { intent: SWISS }).score);
  });

  it('always produces a why-we-recommend sentence', () => {
    const result = scoreProduct(makeProduct({ title: 'Women Knit Sweater', price: 999 }), { intent: SWISS });
    expect(result.explanation.length).toBeGreaterThan(15);
    expect(result.explanation.endsWith('.')).toBe(true);
    expect(result.explanationSource).toBe('deterministic');
  });

  it('respects a stated brand exclusion', () => {
    const intent = { ...SWISS, excludeBrands: ['Test Brand'] };
    expect(scoreProduct(makeProduct(), { intent }).components.userPreferences).toBe(0);
  });

  it('reports every component so the score is explainable', () => {
    const c = scoreProduct(makeProduct(), { intent: SWISS }).components;
    expect(Object.keys(c).sort()).toEqual(Object.keys(DEFAULT_WEIGHTS).sort());
    expect(Object.values(c).every((v) => v >= 0 && v <= 1)).toBe(true);
  });
});

describe('trust score', () => {
  it('returns null when there is not enough signal', () => {
    const bare = makeProduct({ images: [], sizes: undefined, mrp: undefined, brand: undefined, availability: 'unknown', dataOrigin: 'search_api', productUrl: 'https://unknown-shop.example/p' });
    expect(trustScore(bare).score).toBeNull();
  });

  it('scores a complete merchant-fed product highly', () => {
    const rich = makeProduct({ rating: 4.5, reviewCount: 800, productUrl: 'https://myntra.com/p/1' });
    const t = trustScore(rich);
    expect(t.score).not.toBeNull();
    expect(t.score!).toBeGreaterThan(7);
    expect(t.score!).toBeLessThanOrEqual(10);
  });

  it('flags implausible discounts instead of rewarding them', () => {
    const normal = trustScore(makeProduct({ rating: 4.2, reviewCount: 300, mrp: 2000, price: 1400, productUrl: 'https://myntra.com/p' }));
    const absurd = trustScore(makeProduct({ rating: 4.2, reviewCount: 300, mrp: 20000, price: 999, productUrl: 'https://myntra.com/p' }));
    expect(absurd.score!).toBeLessThan(normal.score!);
  });
});

describe('sponsored vs organic', () => {
  beforeEach(() => __resetSponsored());

  const ranked = () =>
    Array.from({ length: 6 }, (_, i) =>
      makeProduct({ id: `p${i}`, title: `Product ${i}`, brand: i === 3 ? 'PaidBrand' : 'Test Brand', match: { score: 90 - i * 5, components: {} as never, reasons: [], explanation: 'x', explanationSource: 'deterministic' } }),
    );

  it('labels sponsored products without touching their score', () => {
    setSponsoredListings([{ id: 'l1', sponsorId: 'sp1', sponsorName: 'Paid', brand: 'PaidBrand' }]);
    const tagged = tagSponsored(ranked());
    const sponsored = tagged.find((p) => p.listing === 'SPONSORED')!;
    expect(sponsored.brand).toBe('PaidBrand');
    expect(sponsored.match!.score).toBe(75);
    expect(tagged.filter((p) => p.listing === 'SPONSORED')).toHaveLength(1);
  });

  it('never reorders organic results — organic-only is a pure removal', () => {
    setSponsoredListings([{ id: 'l1', sponsorId: 'sp1', sponsorName: 'Paid', brand: 'PaidBrand' }]);
    const tagged = tagSponsored(ranked());
    const withSponsored = applySponsoredPlacement(tagged, false);
    const organicOnly = applySponsoredPlacement(tagged, true);

    const organicOrderInMixed = withSponsored.filter((p) => p.listing !== 'SPONSORED').map((p) => p.id);
    expect(organicOrderInMixed).toEqual(organicOnly.map((p) => p.id));
    expect(withSponsored.some((p) => p.listing === 'SPONSORED')).toBe(true);
    expect(organicOnly.some((p) => p.listing === 'SPONSORED')).toBe(false);
  });

  it('shows nothing sponsored when no sponsorships are active', () => {
    const out = applySponsoredPlacement(tagSponsored(ranked()), false);
    expect(out.every((p) => p.listing === 'ORGANIC')).toBe(true);
  });
});

describe('outfit composition', () => {
  const pool = () => {
    const specs = SWISS.slots;
    const priceFor: Record<string, number[]> = {
      outerwear: [1199, 2400, 3500],
      top: [899, 1400],
      bottom: [799, 1600],
      footwear: [1799],
      accessory: [399],
    };
    const out = [];
    for (const spec of specs) {
      const prices = priceFor[spec.slot] ?? [999];
      for (const [i, price] of prices.entries()) {
        out.push(
          makeProduct({
            id: `${spec.id}-${i}`,
            title: `Women ${spec.slot} option ${i}`,
            slot: spec.slot,
            foundForSpec: spec.id,
            price,
            match: { score: 90 - i * 10, components: {} as never, reasons: [], explanation: 'x', explanationSource: 'deterministic' },
          }),
        );
      }
    }
    return out;
  };

  it('builds looks that respect the per-outfit budget', () => {
    const outfits = composeOutfits(pool(), SWISS, 2);
    expect(outfits.length).toBeGreaterThan(0);
    for (const o of outfits) {
      expect(o.total).toBeLessThanOrEqual(3000);
      expect(o.withinBudget).toBe(true);
      expect(o.items.length).toBeGreaterThanOrEqual(2);
      expect(o.total).toBe(o.items.reduce((s, i) => s + i.price, 0));
    }
  });

  it('trades down rather than blowing the budget', () => {
    const outfits = composeOutfits(pool(), SWISS, 1);
    const outer = outfits[0].items.find((i) => i.slot === 'outerwear');
    // The 3,500 jacket alone would exceed the budget, so it must not be chosen.
    expect(outer?.price).toBeLessThan(3000);
  });

  it('never reuses the same product across two outfits', () => {
    const outfits = composeOutfits(pool(), SWISS, 3);
    const ids = outfits.flatMap((o) => o.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('explains the trade-off it made', () => {
    const [first] = composeOutfits(pool(), SWISS, 1);
    expect(first.explanation).toMatch(/layer|budget|₹/i);
  });

  it('returns nothing for single-product intents', () => {
    const intent = heuristicIntent('running shoes under ₹6,000');
    expect(composeOutfits(pool(), intent)).toHaveLength(0);
  });
});
