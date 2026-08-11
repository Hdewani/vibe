import { track } from './analytics';
import { config } from './config';
import { expandQueries, intentHeadline, intentSubline, parseIntent } from './intent';
import { llmAvailable, llmJson } from './llm/client';
import { applyHardFilters, dedupeProducts } from './normalize/dedupe';
import { composeOutfits } from './outfit/compose';
import { scoreProduct } from './rank/score';
import { applySponsoredPlacement, tagSponsored } from './rank/sponsored';
import { trustScore } from './rank/trust';
import { activeSources, inactiveSources } from './sources/registry';
import { getOfferState, listOffers, recordSearch, recordSnapshot } from './store';
import { buildBuyingOptions } from './buying';
import { offersForProduct, selectOffer } from './offers/select';
import { applyOffer } from './offers/eligibility';
import type {
  Outfit,
  PipelineEvent,
  Product,
  ProductSource,
  ScoreWeights,
  SearchSummary,
  ShoppingIntent,
  SourceOutcome,
  UserProfile,
} from './types';
import { hash, mapPool, nowIso, slugId, withTimeout } from './util';

// ---------------------------------------------------------------------------
// The search pipeline.
//
//   USER QUERY → Intent → Query expansion → Parallel source search →
//   Normalisation → Dedupe → Filtering → Deterministic ranking →
//   Outfit composition → Explanations → Streamed results
//
// Every stage yields an event so the UI can render progressively. One broken
// source can never block or fail the whole search.
// ---------------------------------------------------------------------------

export type SearchInput = {
  query: string;
  userId: string;
  profile?: UserProfile;
  organicOnly?: boolean;
  weights?: Partial<ScoreWeights>;
  /** Restrict to specific source ids, e.g. ["shopify_d2c"] for "only D2C". */
  onlySources?: string[];
  intentOverride?: ShoppingIntent;
  maxQueriesPerSlot?: number;
};

const ev = (stage: string, message: string): PipelineEvent => ({ type: 'status', stage, message, at: nowIso() });

export async function* runSearch(input: SearchInput): AsyncGenerator<PipelineEvent> {
  const startedAt = Date.now();
  const searchId = slugId('s', hash(input.query + input.userId), Date.now().toString(36));

  yield ev('intent', 'Understanding what you are looking for…');
  await track('search_started', { queryLength: input.query.length }, searchId);

  // 1. Intent -------------------------------------------------------------
  const intent = input.intentOverride ?? (await parseIntent(input.query, input.profile));
  yield { type: 'intent', intent };
  await track('intent_parsed', {
    domain: intent.domain,
    mode: intent.mode,
    parsedBy: intent.parsedBy,
    hasBudget: Boolean(intent.budgetPerItem ?? intent.budgetPerOutfit ?? intent.budgetTotal),
    destination: intent.destination ?? null,
  }, searchId);

  // 2. Query expansion -----------------------------------------------------
  const maxPerSlot = input.maxQueriesPerSlot ?? 2;
  const allQueries = expandQueries(intent);
  const perSlotCount = new Map<string, number>();
  const queries = allQueries.filter((q) => {
    const key = `${q.slot}`;
    const n = perSlotCount.get(key) ?? 0;
    if (n >= maxPerSlot) return false;
    perSlotCount.set(key, n + 1);
    return true;
  });
  yield { type: 'queries', queries: allQueries.map((q) => q.text) };

  // 3. Sources -------------------------------------------------------------
  let sources = activeSources();
  if (input.onlySources?.length) sources = sources.filter((s) => input.onlySources!.includes(s.id));
  const skipped = inactiveSources();

  if (!sources.length) {
    yield {
      type: 'notice',
      level: 'error',
      message:
        'No product sources are currently available. Check your configuration — see .env.example for the search provider settings.',
    };
    yield { type: 'done', searchId, latencyMs: Date.now() - startedAt };
    return;
  }

  yield ev('search', `Finding the best options across ${sources.length} source${sources.length > 1 ? 's' : ''}…`);
  for (const s of skipped) {
    yield { type: 'notice', level: 'info', message: `${s.label}: ${s.reason}` };
  }

  // 4. Parallel retrieval ---------------------------------------------------
  const collected: Product[] = [];
  const outcomes: SourceOutcome[] = [];

  const perSource = sources.map((source) => ({ source }));
  const results = await mapPool(perSource, Math.max(2, Math.min(config.maxConcurrency, sources.length)), async ({ source }) => {
    const t0 = Date.now();
    try {
      const found = await withTimeout(runSourceQueries(source, queries, intent), config.sourceTimeoutMs + 3000, source.label);
      return { source, found, latencyMs: Date.now() - t0, error: undefined as string | undefined };
    } catch (e) {
      return { source, found: [] as Product[], latencyMs: Date.now() - t0, error: (e as Error).message };
    }
  });

  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    const { source, found, latencyMs, error } = r.value;
    collected.push(...found);
    outcomes.push({
      sourceId: source.id,
      sourceLabel: source.label,
      status: error ? (/timed out/i.test(error) ? 'timeout' : 'error') : found.length ? 'ok' : 'empty',
      productCount: found.length,
      latencyMs,
      message: error,
    });
  }
  for (const outcome of outcomes) yield { type: 'source', outcome };
  await track('products_retrieved', { raw: collected.length, sources: outcomes.length }, searchId);

  // 5. Dedupe + hard filters ------------------------------------------------
  const deduped = dedupeProducts(collected);
  const filtered = applyHardFilters(deduped, {
    excludeBrands: intent.excludeBrands,
    avoidColors: intent.avoidColors,
    size: intent.size,
    maxPrice: hardCeiling(intent),
  });

  // 6. Score ----------------------------------------------------------------
  const scored = filtered.map((p) => ({
    ...p,
    match: scoreProduct(p, { intent, profile: input.profile, weights: input.weights }),
    trust: trustScore(p),
  }));
  scored.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));

  // 6b. Offers & buying options -------------------------------------------
  //
  // Runs AFTER ranking, deliberately. The product principle is
  // Intent → Products → Compare → Decision → Offer: promotions help the shopper
  // get the best price on the right product, they never decide which product
  // is the right one. Nothing below touches `match.score`.
  const [allOffers, offerState] = await Promise.all([listOffers(), getOfferState(input.userId)]);

  const withCommerce = scored.map((p) => {
    const productOffers = offersForProduct(allOffers, {
      price: p.price,
      source: p.source,
      brand: p.brand,
      category: p.category ?? p.slot,
      slot: p.slot,
      id: p.id,
    }, offerState);

    const applied = productOffers.map((o) =>
      applyOffer(o, p.price, {
        user: offerState,
        price: p.price,
        source: p.source,
        brand: p.brand,
        category: p.category ?? p.slot,
        productId: p.id,
      }),
    );

    return {
      ...p,
      appliedOffers: applied.length ? applied : undefined,
      buyingOptions: buildBuyingOptions(p, allOffers, offerState),
    };
  });

  const tagged = tagSponsored(withCommerce);
  const display = applySponsoredPlacement(tagged, input.organicOnly ?? false);

  // Contextual promotion for this search — chosen from the parsed intent.
  const contextualOffer = selectOffer(allOffers, { user: offerState, intent, slot: 'results' });
  yield { type: 'offer', offer: contextualOffer };

  // 7. Outfits --------------------------------------------------------------
  const organicRanked = tagged.filter((p) => p.listing !== 'SPONSORED');
  let outfits: Outfit[] = composeOutfits(organicRanked, intent);

  // 8. Explanations ---------------------------------------------------------
  const top = display.slice(0, 24);
  const enriched = await upgradeExplanations(top, outfits, intent);
  outfits = enriched.outfits;

  yield { type: 'products', products: [...enriched.products, ...display.slice(24)], total: display.length };
  if (outfits.length) yield { type: 'outfits', outfits };

  // 9. Summary --------------------------------------------------------------
  const succeeded = outcomes.filter((o) => o.status === 'ok').length;
  const summary: SearchSummary = {
    searchId,
    headline: intentHeadline(intent),
    subline: intentSubline(intent),
    totalProducts: display.length,
    sourcesQueried: outcomes.length,
    sourcesSucceeded: succeeded,
    mode: config.mode,
    ...shortfallFor(display, outfits, intent),
  };
  yield { type: 'summary', summary };

  // 10. Persist -------------------------------------------------------------
  const latencyMs = Date.now() - startedAt;
  await recordSearch({
    id: searchId,
    userId: input.userId,
    query: input.query,
    intent,
    resultCount: display.length,
    sources: outcomes,
    latencyMs,
    createdAt: nowIso(),
  }).catch(() => undefined);
  await Promise.all(display.slice(0, 40).map((p) => recordSnapshot(p).catch(() => undefined)));

  yield { type: 'done', searchId, latencyMs };
}

/** A generous absolute ceiling so obviously-out-of-range items never show. */
function hardCeiling(intent: ShoppingIntent): number | undefined {
  if (intent.budgetPerItem) return Math.round(intent.budgetPerItem * 1.15);
  if (intent.budgetPerOutfit) return Math.round(intent.budgetPerOutfit * 1.05);
  if (intent.budgetTotal && intent.mode === 'products') return Math.round(intent.budgetTotal * 1.15);
  return undefined;
}

async function runSourceQueries(
  source: ProductSource,
  queries: ReturnType<typeof expandQueries>,
  intent: ShoppingIntent,
): Promise<Product[]> {
  const settled = await mapPool(queries, Math.max(2, Math.floor(config.maxConcurrency / 2)), async (q) => {
    const found = await withTimeout(source.search(q), config.sourceTimeoutMs, `${source.label} "${q.text}"`);
    const spec = intent.slots.find((s) => s.slot === q.slot && s.queries.some((sq) => q.text.includes(sq.slice(0, 12))))
      ?? intent.slots.find((s) => s.slot === q.slot);
    return found.map((p) => ({ ...p, foundForSpec: spec?.id, foundForQuery: q.text }));
  });
  const out: Product[] = [];
  let failures = 0;
  let lastError: unknown;
  settled.forEach((r) => {
    if (r.status === 'fulfilled') out.push(...r.value);
    else {
      failures += 1;
      lastError = r.reason;
    }
  });
  // A source whose every query failed is broken, not merely empty — surface it
  // as an error so the UI and the admin health view tell the truth.
  if (failures === settled.length && settled.length > 0) {
    throw lastError instanceof Error ? lastError : new Error(`${source.label} failed`);
  }
  return out;
}

function shortfallFor(products: Product[], outfits: Outfit[], intent: ShoppingIntent): Partial<SearchSummary> {
  const enough = intent.mode === 'outfits' ? outfits.length >= Math.max(1, (intent.itemCount ?? 3) - 1) : products.length >= 6;
  if (enough && products.length >= 4) return {};

  const suggestions: string[] = [];
  const budget = intent.budgetPerOutfit ?? intent.budgetPerItem ?? intent.budgetTotal;
  if (budget) suggestions.push(`Increase the budget to ₹${Math.round((budget * 1.4) / 100) * 100}`);
  if (intent.style?.length) suggestions.push('Relax the style preference');
  if (intent.avoidColors?.length) suggestions.push(`Allow ${intent.avoidColors.join('/')} again`);
  if (intent.size) suggestions.push(`Show items without a confirmed size ${intent.size}`);
  suggestions.push('Search fewer categories at once');

  return {
    shortfall:
      products.length === 0
        ? 'I could not find verified products matching all your requirements right now.'
        : `I couldn't find enough verified products matching all your requirements. I found ${products.length} close ${products.length === 1 ? 'match' : 'matches'}.`,
    relaxationSuggestions: suggestions.slice(0, 4),
  };
}

// --- LLM explanation upgrade -------------------------------------------------

type ExplanationPayload = { products?: { id: string; why: string }[]; outfits?: { id: string; name?: string; why: string }[] };

/**
 * Rewrites the deterministic explanation into something more natural.
 * The SCORE is never touched here — only the sentence. If the model is absent
 * or fails, the deterministic explanation stands.
 */
async function upgradeExplanations(
  products: Product[],
  outfits: Outfit[],
  intent: ShoppingIntent,
): Promise<{ products: Product[]; outfits: Outfit[] }> {
  if (!llmAvailable() || (!products.length && !outfits.length)) return { products, outfits };

  const payload = await llmJson<ExplanationPayload>(
    [
      {
        role: 'system',
        content:
          'You write one-sentence shopping recommendations for a personal-shopping app. Ground every sentence ONLY in the facts given. Never invent prices, stock, ratings, materials or claims. Max 26 words each. Return JSON: {"products":[{"id","why"}],"outfits":[{"id","name","why"}]}.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          request: intent.rawQuery,
          weather: intent.weatherProfile ?? null,
          budget_per_outfit: intent.budgetPerOutfit ?? null,
          budget_per_item: intent.budgetPerItem ?? null,
          style: intent.style ?? null,
          products: products.slice(0, 10).map((p) => ({
            id: p.id,
            title: p.title,
            brand: p.brand,
            price: p.price,
            source: p.sourceLabel,
            colors: p.colors?.slice(0, 3),
            score: p.match?.score,
            signals: p.match?.reasons,
          })),
          outfits: outfits.map((o) => ({
            id: o.id,
            total: o.total,
            budget: o.budget,
            items: o.items.map((i) => ({ title: i.title, price: i.price, brand: i.brand })),
          })),
        }),
      },
    ],
    10000,
  );

  if (!payload) return { products, outfits };

  const productMap = new Map((payload.products ?? []).map((p) => [p.id, p.why]));
  const outfitMap = new Map((payload.outfits ?? []).map((o) => [o.id, o]));

  return {
    products: products.map((p) => {
      const why = productMap.get(p.id);
      if (!why || !p.match) return p;
      return { ...p, match: { ...p.match, explanation: why.trim(), explanationSource: 'llm' as const } };
    }),
    outfits: outfits.map((o) => {
      const upgrade = outfitMap.get(o.id);
      if (!upgrade) return o;
      return { ...o, name: upgrade.name?.trim() || o.name, explanation: upgrade.why.trim() || o.explanation };
    }),
  };
}

/** Non-streaming convenience wrapper — used by tests and the refine endpoint. */
export async function runSearchToCompletion(input: SearchInput): Promise<{
  intent?: ShoppingIntent;
  products: Product[];
  outfits: Outfit[];
  summary?: SearchSummary;
  sources: SourceOutcome[];
  notices: string[];
}> {
  let intent: ShoppingIntent | undefined;
  let products: Product[] = [];
  let outfits: Outfit[] = [];
  let summary: SearchSummary | undefined;
  const sources: SourceOutcome[] = [];
  const notices: string[] = [];

  for await (const event of runSearch(input)) {
    if (event.type === 'intent') intent = event.intent;
    else if (event.type === 'products') products = event.products;
    else if (event.type === 'outfits') outfits = event.outfits;
    else if (event.type === 'summary') summary = event.summary;
    else if (event.type === 'source') sources.push(event.outcome);
    else if (event.type === 'notice') notices.push(event.message);
  }
  return { intent, products, outfits, summary, sources, notices };
}
