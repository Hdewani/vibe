import { track } from '@/lib/analytics';
import { jsonError, rateLimit, sanitizeText, userIdFrom, ValidationError } from '@/lib/http';
import { applyHardFilters } from '@/lib/normalize/dedupe';
import { composeOutfits } from '@/lib/outfit/compose';
import { runSearchToCompletion } from '@/lib/pipeline';
import { scoreProduct } from '@/lib/rank/score';
import { applySponsoredPlacement } from '@/lib/rank/sponsored';
import { parseRefinement, refinementChips } from '@/lib/refine';
import { getProfile } from '@/lib/store';
import type { Product, ShoppingIntent } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// A refinement that requires re-searching fans out to every source again.
export const maxDuration = 60;

/**
 * POST /api/refine
 *
 * Conversational follow-up. Cheap refinements ("avoid black", "more stylish")
 * re-rank the products the client already holds — instant, no network. Changes
 * that alter *what* to look for trigger a fresh search.
 */
export async function POST(req: Request) {
  const limit = rateLimit(req);
  if (!limit.ok) return jsonError('Too many requests. Please wait a moment.', 429, { retryAfter: limit.retryAfter });

  let body: { message?: unknown; intent?: ShoppingIntent; products?: Product[]; userId?: unknown; organicOnly?: unknown; onlyD2C?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonError('Invalid JSON body');
  }

  let message: string;
  try {
    message = sanitizeText(body.message, 'message', 300);
  } catch (e) {
    return jsonError(e instanceof ValidationError ? e.message : 'Invalid request');
  }

  const intent = body.intent;
  if (!intent || typeof intent !== 'object' || !Array.isArray(intent.slots)) {
    return jsonError('A previous search intent is required to refine.');
  }

  const userId = userIdFrom(body.userId);
  const profile = (await getProfile(userId)) ?? undefined;
  const organicOnly = body.organicOnly === true;

  const refinement = parseRefinement(message, intent);
  const nextIntent: ShoppingIntent = { ...intent, ...refinement.intentPatch };
  const onlyD2C = body.onlyD2C === true || /\b(only|just)\s+(d2c|indian brands?|homegrown)/i.test(message);

  await track('search_refined', { message: message.slice(0, 60), requiresResearch: refinement.requiresResearch });

  if (refinement.requiresResearch || !Array.isArray(body.products) || body.products.length === 0) {
    const result = await runSearchToCompletion({
      query: nextIntent.rawQuery,
      userId,
      profile,
      organicOnly,
      weights: refinement.weightPatch,
      intentOverride: nextIntent,
      onlySources: onlyD2C ? ['shopify_d2c'] : undefined,
    });
    return Response.json({
      acknowledgement: refinement.acknowledgement,
      researched: true,
      intent: result.intent ?? nextIntent,
      products: result.products,
      outfits: result.outfits,
      summary: result.summary,
      sources: result.sources,
      chips: refinementChips(nextIntent),
    });
  }

  // Fast path — re-rank in place.
  const pool = onlyD2C ? body.products.filter((p) => p.source === 'shopify_d2c') : body.products;
  const filtered = applyHardFilters(pool, {
    excludeBrands: nextIntent.excludeBrands,
    avoidColors: nextIntent.avoidColors,
    maxPrice: nextIntent.budgetPerItem ?? (nextIntent.budgetPerOutfit ? Math.round(nextIntent.budgetPerOutfit * 1.05) : undefined),
    size: nextIntent.size,
  });

  const rescored = filtered.map((p) => ({
    ...p,
    match: scoreProduct(p, { intent: nextIntent, profile, weights: refinement.weightPatch }),
  }));
  rescored.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));

  const display = applySponsoredPlacement(rescored, organicOnly);
  const outfits = composeOutfits(rescored.filter((p) => p.listing !== 'SPONSORED'), nextIntent);

  const removed = body.products.length - filtered.length;
  return Response.json({
    acknowledgement:
      refinement.acknowledgement + (removed > 0 ? ` Removed ${removed} item${removed > 1 ? 's' : ''} that no longer fit.` : ''),
    researched: false,
    intent: nextIntent,
    products: display,
    outfits,
    chips: refinementChips(nextIntent),
  });
}
