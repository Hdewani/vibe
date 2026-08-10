import type { ProductSearchQuery, ShoppingIntent, UserProfile } from '../types';
import { unique } from '../util';
import { heuristicIntent } from './heuristic';
import { refineIntentWithLlm } from './llm';

export { heuristicIntent } from './heuristic';
export { planSlots } from './slots';
export { mergeLlmIntent } from './llm';

/**
 * Full intent extraction: deterministic parse first, LLM refinement second.
 * Always resolves — a failed/absent LLM simply returns the heuristic intent.
 */
export async function parseIntent(rawQuery: string, profile?: UserProfile): Promise<ShoppingIntent> {
  const base = heuristicIntent(rawQuery.trim(), profile);
  try {
    return await refineIntentWithLlm(base, profile);
  } catch {
    return base;
  }
}

/** Per-slot budget ceiling used both for search filters and outfit assembly. */
export function slotBudget(intent: ShoppingIntent, budgetShare: number): number | undefined {
  const outfitBudget = intent.budgetPerOutfit ?? (intent.budgetTotal && intent.mode === 'outfits' ? intent.budgetTotal : undefined);
  if (outfitBudget) {
    // Allow headroom: an item may exceed its nominal share as long as the whole
    // look fits. The composer enforces the hard total.
    return Math.round(outfitBudget * Math.min(1, budgetShare * 1.6));
  }
  if (intent.budgetPerItem) return intent.budgetPerItem;
  if (intent.budgetTotal) return intent.budgetTotal;
  return undefined;
}

/**
 * Query expansion: intent → concrete, deduplicated product search queries.
 * Each query carries the slot it belongs to so results can be composed later.
 */
export function expandQueries(intent: ShoppingIntent, limitPerQuery = 12): ProductSearchQuery[] {
  const out: ProductSearchQuery[] = [];
  const seen = new Set<string>();

  for (const spec of intent.slots) {
    const maxPrice = slotBudget(intent, spec.budgetShare);
    for (const q of spec.queries) {
      const text = decorate(q, intent);
      const key = `${spec.id}|${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        text,
        slot: spec.slot,
        gender: intent.gender,
        maxPrice,
        currency: intent.currency,
        size: intent.size,
        colors: intent.colors,
        brands: intent.brands,
        excludeBrands: intent.excludeBrands,
        domain: intent.domain,
        limit: limitPerQuery,
      });
    }
  }
  return out;
}

/** Adds gender/colour qualifiers to a raw slot query without bloating it. */
function decorate(query: string, intent: ShoppingIntent): string {
  let q = query.trim();
  const lower = q.toLowerCase();
  if (intent.gender && intent.gender !== 'unisex') {
    const g = intent.gender === 'kids' ? 'kids' : intent.gender;
    if (!lower.includes(g) && !lower.includes(g.slice(0, -1))) q = `${g} ${q}`;
  }
  if (intent.colors?.length === 1 && !lower.includes(intent.colors[0])) {
    q = `${q} ${intent.colors[0]}`;
  }
  return q.replace(/\s+/g, ' ').trim();
}

/** Flat list of query strings, for display in the UI ("searched for..."). */
export function queryStrings(intent: ShoppingIntent): string[] {
  return unique(expandQueries(intent).map((q) => q.text));
}

/** Human-readable subline for the results header. */
export function intentSubline(intent: ShoppingIntent): string {
  const bits: string[] = [];
  if (intent.travelMonths?.length) {
    bits.push(intent.travelMonths.map((m) => m[0].toUpperCase() + m.slice(1, 3)).join('–'));
  } else if (intent.season) bits.push(intent.season);
  if (intent.gender) bits.push(intent.gender === 'women' ? "Women's" : intent.gender === 'men' ? "Men's" : intent.gender === 'kids' ? "Kids'" : 'Unisex');
  if (intent.size) bits.push(`Size ${intent.size}`);
  if (intent.occasion) bits.push(intent.occasion[0].toUpperCase() + intent.occasion.slice(1));
  if (intent.budgetPerOutfit) bits.push(`Under ₹${intent.budgetPerOutfit.toLocaleString('en-IN')}/outfit`);
  else if (intent.budgetPerItem) bits.push(`Under ₹${intent.budgetPerItem.toLocaleString('en-IN')}/item`);
  else if (intent.budgetTotal) bits.push(`₹${intent.budgetTotal.toLocaleString('en-IN')} total`);
  return bits.join(' · ');
}

/** Headline for the results page, e.g. "Your Switzerland Trip Edit". */
export function intentHeadline(intent: ShoppingIntent): string {
  if (intent.destination) return `Your ${intent.destination} Trip Edit`;
  if (intent.occasion === 'wedding') return 'Your Wedding Guest Edit';
  if (intent.occasion === 'festive') return 'Your Festive Edit';
  if (intent.occasion === 'work') return 'Your Workwear Edit';
  if (intent.occasion === 'gym') return 'Your Training Edit';
  if (intent.occasion === 'gifting') return 'Your Gift Edit';
  if (intent.domain === 'beauty') return 'Your Beauty Edit';
  if (intent.domain === 'electronics') return 'Your Tech Edit';
  const words = intent.rawQuery.split(/\s+/).slice(0, 6).join(' ');
  return `Your Edit — ${words}${intent.rawQuery.split(/\s+/).length > 6 ? '…' : ''}`;
}
