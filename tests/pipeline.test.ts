import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runSearchToCompletion } from '../src/lib/pipeline';
import { __setSources } from '../src/lib/sources/registry';
import { __clearCache } from '../src/lib/cache';
import { __reset as resetStore } from '../src/lib/store';
import { __resetSponsored } from '../src/lib/rank/sponsored';
import { parseRefinement } from '../src/lib/refine';
import { heuristicIntent } from '../src/lib/intent/heuristic';
import { FakeSource, makeProduct } from './helpers';

// ---------------------------------------------------------------------------
// End-to-end pipeline behaviour, with the network replaced by fake sources.
// The live-network equivalent is `npm run e2e:live`.
// ---------------------------------------------------------------------------

const SWISS_QUERY = "I need women's outfits for Switzerland in October under ₹3,000.";

function catalogue() {
  return [
    makeProduct({ id: 'jacket', title: 'Women Lightweight Puffer Jacket', slot: 'outerwear', price: 1499, sizes: ['S', 'M', 'L'], sizesInStock: ['S', 'M', 'L'] }),
    makeProduct({ id: 'sweater', title: 'Women Merino Knit Sweater', slot: 'top', price: 899, sizes: ['S', 'M'], sizesInStock: ['S', 'M'] }),
    makeProduct({ id: 'trousers', title: 'Women Wide Leg Trousers', slot: 'bottom', price: 799, sizes: ['M', 'L'], sizesInStock: ['M', 'L'] }),
    makeProduct({ id: 'sneakers', title: 'Women White Walking Sneakers', slot: 'footwear', price: 1799, sizes: ['M'], sizesInStock: ['M'] }),
    makeProduct({ id: 'scarf', title: 'Women Wool Scarf Muffler', slot: 'accessory', price: 399, sizes: undefined }),
  ];
}

beforeEach(() => {
  __clearCache();
  resetStore();
  __resetSponsored();
});

afterEach(() => {
  __setSources(null);
});

describe('end-to-end search', () => {
  it('runs the full pipeline and returns ranked, explained, linkable products', async () => {
    __setSources([
      new FakeSource('brand_a', 'Brand A', catalogue()),
      new FakeSource('brand_b', 'Brand B', catalogue().map((p) => ({ ...p, id: `b-${p.id}`, title: `${p.title} II`, price: p.price + 200 }))),
    ]);

    const result = await runSearchToCompletion({ query: SWISS_QUERY, userId: 'test-user' });

    // 1. Intent extracted
    expect(result.intent?.destination?.toLowerCase()).toContain('switzerland');
    expect(result.intent?.gender).toBe('women');
    expect(result.intent?.budgetPerOutfit).toBe(3000);

    // 2. Multiple providers queried
    expect(result.sources.map((s) => s.sourceId).sort()).toEqual(['brand_a', 'brand_b']);
    expect(result.sources.every((s) => s.status === 'ok')).toBe(true);

    // 3. Products returned, normalised and ranked
    expect(result.products.length).toBeGreaterThan(3);
    const scores = result.products.map((p) => p.match!.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);

    // 4. Every product is complete enough to act on
    for (const p of result.products) {
      expect(p.price).toBeGreaterThan(0);
      expect(p.currency).toBe('INR');
      expect(p.productUrl).toMatch(/^https?:\/\//);
      expect(p.sourceLabel.length).toBeGreaterThan(0);
      expect(p.match!.explanation.length).toBeGreaterThan(10);
      expect(p.match!.score).toBeGreaterThanOrEqual(0);
      expect(p.match!.score).toBeLessThanOrEqual(100);
      expect(Date.parse(p.lastCheckedAt)).toBeGreaterThan(0);
    }

    // 5. Outfits composed within budget
    expect(result.outfits.length).toBeGreaterThan(0);
    expect(result.outfits.every((o) => o.total <= 3000)).toBe(true);

    // 6. Summary rendered
    expect(result.summary?.headline).toContain('Trip Edit');
    expect(result.summary?.totalProducts).toBe(result.products.length);
    expect(result.summary?.mode).toBe('live');
  });

  it('keeps working when a source throws', async () => {
    __setSources([new FakeSource('good', 'Good Source', catalogue()), new FakeSource('bad', 'Broken Source', [], 'throw')]);
    const result = await runSearchToCompletion({ query: SWISS_QUERY, userId: 'test-user' });

    expect(result.products.length).toBeGreaterThan(0);
    const broken = result.sources.find((s) => s.sourceId === 'bad')!;
    expect(broken.status).toBe('error');
    expect(broken.productCount).toBe(0);
    expect(result.sources.find((s) => s.sourceId === 'good')!.status).toBe('ok');
  });

  it('times out a hanging source instead of blocking the search', async () => {
    process.env.SOURCE_TIMEOUT_MS = '300';
    __setSources([new FakeSource('good', 'Good Source', catalogue()), new FakeSource('slow', 'Slow Source', [], 'hang')]);

    const started = Date.now();
    const result = await runSearchToCompletion({ query: SWISS_QUERY, userId: 'test-user' });
    const elapsed = Date.now() - started;

    expect(elapsed).toBeLessThan(15000);
    expect(result.products.length).toBeGreaterThan(0);
    expect(result.sources.find((s) => s.sourceId === 'slow')!.status).toMatch(/timeout|error/);
    delete process.env.SOURCE_TIMEOUT_MS;
  });

  it('reports an empty source honestly rather than padding results', async () => {
    __setSources([new FakeSource('empty', 'Empty Source', [], 'empty')]);
    const result = await runSearchToCompletion({ query: SWISS_QUERY, userId: 'test-user' });

    expect(result.products).toHaveLength(0);
    expect(result.sources[0].status).toBe('empty');
    expect(result.summary?.shortfall).toBeTruthy();
    expect(result.summary?.relaxationSuggestions?.length).toBeGreaterThan(0);
    // It must never claim to have found something.
    expect(result.summary?.shortfall).not.toMatch(/here are some products/i);
  });

  it('filters out products the user excluded', async () => {
    __setSources([new FakeSource('a', 'A', catalogue().map((p) => ({ ...p, colors: ['black'] })))]);
    const result = await runSearchToCompletion({ query: `${SWISS_QUERY} I don't like black.`, userId: 'test-user' });
    expect(result.products).toHaveLength(0);
  });

  it('applies the shopper profile when ranking', async () => {
    __setSources([new FakeSource('a', 'A', catalogue())]);
    const withProfile = await runSearchToCompletion({
      query: SWISS_QUERY,
      userId: 'test-user',
      profile: { userId: 'test-user', preferredBrands: ['Test Brand'], styles: ['minimal'], updatedAt: new Date().toISOString() },
    });
    const withoutProfile = await runSearchToCompletion({ query: SWISS_QUERY, userId: 'test-user-2' });
    expect(withProfile.products[0].match!.components.userPreferences).toBeGreaterThan(
      withoutProfile.products[0].match!.components.userPreferences,
    );
  });

  it('does not search one source at a time', async () => {
    const sources = Array.from({ length: 4 }, (_, i) => new FakeSource(`s${i}`, `S${i}`, catalogue()));
    __setSources(sources);
    await runSearchToCompletion({ query: SWISS_QUERY, userId: 'test-user' });
    // Every source received the full expanded query set.
    expect(sources.every((s) => s.calls.length === sources[0].calls.length)).toBe(true);
    expect(sources[0].calls.length).toBeGreaterThan(1);
  });
});

describe('conversational refinement', () => {
  const intent = heuristicIntent(SWISS_QUERY);

  it('re-ranks for warmth without a new search', () => {
    const r = parseRefinement('make it warmer', intent);
    expect(r.requiresResearch).toBe(false);
    expect(r.weightPatch.weatherFit!).toBeGreaterThan(0.1);
  });

  it('removes a disliked colour', () => {
    const r = parseRefinement("I don't like black", intent);
    expect(r.intentPatch.avoidColors).toContain('black');
    expect(r.requiresResearch).toBe(false);
  });

  it('lowers the budget when asked', () => {
    const r = parseRefinement('make it under ₹2,500', intent);
    expect(r.intentPatch.budgetPerOutfit).toBe(2500);
  });

  it('boosts style weight for "more stylish"', () => {
    const r = parseRefinement('more stylish please', intent);
    expect(r.weightPatch.styleMatch!).toBeGreaterThan(0.15);
  });

  it('falls back to a fresh search for anything it cannot interpret', () => {
    expect(parseRefinement('something completely different', intent).requiresResearch).toBe(true);
  });
});
