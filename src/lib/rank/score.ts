import { DEFAULT_WEIGHTS, normalizeWeights } from '../config';
import {
  BREATHABLE_TERMS,
  OCCASIONS,
  STYLE_SYNONYMS,
  WARMTH_LEXICON,
  WATER_RESISTANT_TERMS,
} from '../intent/lexicon';
import { slotBudget } from '../intent';
import type {
  MatchResult,
  Product,
  ScoreWeights,
  ShoppingIntent,
  StylePreference,
  UserProfile,
} from '../types';
import { clamp, formatINR, overlapScore, tokenize } from '../util';

// ---------------------------------------------------------------------------
// Vibe Match — deterministic weighted scoring.
//
// Deliberately NOT an LLM judgement. Every component is a pure function of the
// product and the intent, so the ranking is reproducible, unit-testable, and
// explainable. The LLM only rewrites the explanation sentence afterwards.
// ---------------------------------------------------------------------------

export type ScoreContext = {
  intent: ShoppingIntent;
  profile?: UserProfile;
  weights?: Partial<ScoreWeights>;
};

function productText(p: Product): string {
  return `${p.title} ${p.brand ?? ''} ${p.category ?? ''} ${(p.tags ?? []).join(' ')} ${p.description ?? ''}`;
}

// --- Components -------------------------------------------------------------

export function intentMatchScore(p: Product, intent: ShoppingIntent): number {
  const doc = tokenize(productText(p));
  const queryTokens = tokenize(intent.rawQuery);
  const slotSpec = intent.slots.find((s) => s.id === p.foundForSpec);
  const slotTokens = slotSpec ? tokenize(slotSpec.queries.join(' ')) : [];

  const querySide = overlapScore(queryTokens, doc);
  const slotSide = slotTokens.length ? overlapScore(slotTokens, doc) : querySide;

  let score = slotTokens.length ? slotSide * 0.65 + querySide * 0.35 : querySide;

  // Category agreement is a strong signal.
  if (slotSpec && p.slot === slotSpec.slot) score += 0.18;
  else if (slotSpec && p.slot && p.slot !== slotSpec.slot) score -= 0.15;

  // Gendered products that contradict the request are heavily penalised.
  if (intent.gender === 'women' && /\bmen'?s?\b/i.test(p.title) && !/women/i.test(p.title)) score -= 0.45;
  if (intent.gender === 'men' && /\bwomen'?s?\b/i.test(p.title)) score -= 0.45;

  return clamp(score);
}

export function budgetFitScore(p: Product, intent: ShoppingIntent): number {
  const spec = intent.slots.find((s) => s.id === p.foundForSpec);
  const ceiling = spec ? slotBudget(intent, spec.budgetShare) : intent.budgetPerItem ?? intent.budgetPerOutfit ?? intent.budgetTotal;
  if (!ceiling) return 0.6; // no stated budget — neutral, not free points

  const ratio = p.price / ceiling;
  if (ratio > 1.35) return 0; // clearly out of reach
  if (ratio > 1) return clamp(0.35 * (1.35 - ratio) / 0.35);
  // Inside budget: reward value, but do not reward suspiciously cheap items
  // just for being cheap — the sweet spot is 45–95% of the ceiling.
  if (ratio >= 0.45) return clamp(0.75 + (1 - Math.abs(ratio - 0.7) / 0.6) * 0.25);
  return clamp(0.55 + ratio);
}

export function styleMatchScore(p: Product, intent: ShoppingIntent, profile?: UserProfile): number {
  const wanted: StylePreference[] = [
    ...((intent.style ?? []) as StylePreference[]),
    ...(profile?.styles ?? []),
  ].filter((s) => s in STYLE_SYNONYMS);
  if (!wanted.length) return 0.6;

  const hay = productText(p).toLowerCase();
  let best = 0;
  for (const style of wanted) {
    const syns = STYLE_SYNONYMS[style];
    const hits = syns.filter((s) => hay.includes(s)).length;
    best = Math.max(best, hits === 0 ? 0.45 : clamp(0.6 + hits * 0.18));
  }
  // Colour agreement reads as style agreement.
  if (intent.colors?.length) {
    const colours = (p.colors ?? []).map((c) => c.toLowerCase()).join(' ') + ' ' + hay;
    if (intent.colors.some((c) => colours.includes(c.toLowerCase()))) best = clamp(best + 0.15);
  }
  if (intent.avoidColors?.length) {
    const declared = (p.colors ?? []).map((c) => c.toLowerCase());
    if (declared.length && declared.every((c) => intent.avoidColors!.some((a) => c.includes(a.toLowerCase())))) best = 0;
  }
  return best;
}

export function occasionFitScore(p: Product, intent: ShoppingIntent): number {
  if (!intent.occasion) return 0.6;
  const terms = OCCASIONS[intent.occasion] ?? [intent.occasion];
  const hay = productText(p).toLowerCase();
  const hits = terms.filter((t) => hay.includes(t)).length;
  if (hits) return clamp(0.75 + hits * 0.12);

  // Occasion-appropriate proxies when the merchant doesn't tag occasions.
  const proxies: Record<string, string[]> = {
    work: ['formal', 'tailored', 'office', 'shirt', 'trouser', 'blazer', 'loafer'],
    gym: ['dry fit', 'active', 'performance', 'stretch', 'training', 'sports'],
    travel: ['lightweight', 'packable', 'water resistant', 'comfort', 'wrinkle'],
    wedding: ['embroider', 'ethnic', 'silk', 'sequin', 'zari', 'kurta', 'saree', 'lehenga'],
    festive: ['ethnic', 'embroider', 'kurta', 'festive', 'silk'],
    party: ['satin', 'sequin', 'bodycon', 'shimmer', 'party'],
    beach: ['linen', 'resort', 'swim', 'breathable', 'cotton'],
  };
  const proxy = proxies[intent.occasion];
  if (proxy?.some((t) => hay.includes(t))) return 0.68;
  return 0.45;
}

/**
 * Garment warmth on 0..1 from its text.
 * The most *specific* matching term wins, so "linen sleeveless top" reads as
 * light (sleeveless) rather than mid-weight (top), and "cotton turtleneck"
 * reads as warm (turtleneck) rather than light (cotton).
 */
export function garmentWarmth(text: string): number | null {
  const hay = ` ${text.toLowerCase()} `;
  let best: { warmth: number; length: number } | null = null;
  for (const band of WARMTH_LEXICON) {
    for (const term of band.terms) {
      if (!hay.includes(term)) continue;
      if (!best || term.length > best.length) best = { warmth: band.warmth, length: term.length };
    }
  }
  return best ? best.warmth : null;
}

export function weatherFitScore(p: Product, intent: ShoppingIntent): number {
  const w = intent.weatherProfile;
  if (!w) return 0.6;
  const text = productText(p);
  const hay = text.toLowerCase();
  const warmth = garmentWarmth(text);

  let score = 0.5;
  if (w.cold || w.cool) {
    const target = w.cold ? 0.85 : 0.6;
    if (warmth === null) score = 0.5;
    else score = clamp(1 - Math.abs(warmth - target) * 1.1);
    if (w.layeringRequired && /layer|thermal|base layer|cardigan|shacket|fleece/.test(hay)) score = clamp(score + 0.12);
    if (w.rainPossible && WATER_RESISTANT_TERMS.some((t) => hay.includes(t))) score = clamp(score + 0.12);
    if (w.snowPossible && /down|insulated|waterproof|thermal/.test(hay)) score = clamp(score + 0.1);
  } else if (w.hot) {
    const breathable = BREATHABLE_TERMS.filter((t) => hay.includes(t)).length;
    score = warmth === null ? 0.55 : clamp(1 - warmth);
    if (breathable) score = clamp(score + 0.15 * Math.min(2, breathable));
    if (w.humid && /quick dry|moisture|breathable|linen/.test(hay)) score = clamp(score + 0.1);
  }
  return score;
}

export function userPreferenceScore(p: Product, intent: ShoppingIntent, profile?: UserProfile): number {
  let score = 0.6;
  const brandHay = `${p.brand ?? ''} ${p.sourceLabel}`.toLowerCase();

  const preferred = [...(intent.brands ?? []), ...(profile?.preferredBrands ?? [])].map((b) => b.toLowerCase());
  const avoided = [...(intent.excludeBrands ?? []), ...(profile?.avoidBrands ?? [])].map((b) => b.toLowerCase());
  if (preferred.some((b) => brandHay.includes(b))) score += 0.3;
  if (avoided.some((b) => brandHay.includes(b))) return 0;

  if (profile?.priceRange) {
    const { min, max } = profile.priceRange;
    if (p.price >= min && p.price <= max) score += 0.12;
    else score -= 0.1;
  }
  if (profile?.preferredCategories?.length && p.slot && profile.preferredCategories.includes(p.slot)) score += 0.08;

  if (intent.size && p.sizes?.length) {
    const stock = (p.sizesInStock ?? p.sizes).map((s) => s.toUpperCase());
    if (stock.includes(intent.size.toUpperCase())) score += 0.12;
  }
  return clamp(score);
}

export function productQualityScore(p: Product): number {
  let score = 0.4;
  if (p.rating !== undefined) {
    score = clamp(p.rating / 5);
    if ((p.reviewCount ?? 0) >= 50) score = clamp(score + 0.1);
    if ((p.reviewCount ?? 0) < 5) score = clamp(score - 0.1);
  } else {
    // No ratings available — judge on data completeness, never invent a rating.
    const signals = [p.images.length > 0, Boolean(p.description), Boolean(p.sizes?.length), Boolean(p.mrp), Boolean(p.brand)];
    score = 0.35 + 0.1 * signals.filter(Boolean).length;
  }
  if (p.discountPercent && p.discountPercent > 80) score = clamp(score - 0.15); // implausible discounts
  return clamp(score);
}

export function availabilityScore(p: Product): number {
  if (p.availability === 'in_stock') return 1;
  if (p.availability === 'out_of_stock') return 0;
  return 0.55; // unknown — neither rewarded nor punished into oblivion
}

// --- Aggregate ---------------------------------------------------------------

export function scoreProduct(p: Product, ctx: ScoreContext): MatchResult {
  const weights = normalizeWeights(ctx.weights ?? {});
  const { intent, profile } = ctx;

  const components = {
    intentMatch: intentMatchScore(p, intent),
    budgetFit: budgetFitScore(p, intent),
    styleMatch: styleMatchScore(p, intent, profile),
    occasionFit: occasionFitScore(p, intent),
    weatherFit: weatherFitScore(p, intent),
    userPreferences: userPreferenceScore(p, intent, profile),
    productQuality: productQualityScore(p),
    availability: availabilityScore(p),
  };

  const raw = (Object.keys(components) as (keyof ScoreWeights)[]).reduce(
    (sum, k) => sum + components[k] * weights[k],
    0,
  );

  const reasons = buildReasons(p, intent, components);
  return {
    score: Math.round(clamp(raw) * 100),
    components,
    reasons,
    explanation: composeExplanation(p, intent, components, reasons),
    explanationSource: 'deterministic',
  };
}

function buildReasons(p: Product, intent: ShoppingIntent, c: Record<keyof ScoreWeights, number>): string[] {
  const reasons: string[] = [];
  const w = intent.weatherProfile;

  if (c.weatherFit >= 0.72 && w) {
    if (w.cold || w.cool) reasons.push(`warm enough for ${intent.destination ? `${intent.destination}'s` : 'the'} ${intent.season?.toLowerCase() ?? 'cool'} conditions`);
    else if (w.hot) reasons.push('breathable for hot, humid days');
  }
  if (c.budgetFit >= 0.8) {
    const ceiling = intent.budgetPerOutfit ?? intent.budgetPerItem ?? intent.budgetTotal;
    if (ceiling) {
      const headroom = ceiling - p.price;
      if (intent.budgetPerOutfit && headroom > 0) reasons.push(`leaves ${formatINR(headroom)} of your outfit budget for layering`);
      else reasons.push(`comfortably inside your ${formatINR(ceiling)} budget`);
    }
  }
  if (c.styleMatch >= 0.75 && intent.style?.length) reasons.push(`fits your ${intent.style[0]} style`);
  if (c.occasionFit >= 0.72 && intent.occasion) reasons.push(`suited to ${intent.occasion}`);
  if (p.availability === 'in_stock' && intent.size && (p.sizesInStock ?? []).map((s) => s.toUpperCase()).includes(intent.size.toUpperCase())) {
    reasons.push(`size ${intent.size} in stock right now`);
  }
  if (p.discountPercent && p.discountPercent >= 25 && p.mrp) {
    reasons.push(`${p.discountPercent}% off ${formatINR(p.mrp)}`);
  }
  if (c.intentMatch >= 0.7) reasons.push('closely matches what you asked for');
  return reasons.slice(0, 4);
}

function composeExplanation(
  p: Product,
  intent: ShoppingIntent,
  c: Record<keyof ScoreWeights, number>,
  reasons: string[],
): string {
  if (!reasons.length) {
    return `Closest available match for "${intent.rawQuery.slice(0, 60)}" from ${p.sourceLabel}.`;
  }
  const head = reasons[0][0].toUpperCase() + reasons[0].slice(1);
  const tail = reasons.slice(1, 3);
  if (!tail.length) return `${head}.`;
  return `${head}, ${tail.join(', and ')}.`;
}

export { DEFAULT_WEIGHTS };
