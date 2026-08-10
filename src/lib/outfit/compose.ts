import type { IntentSlotSpec, Outfit, Product, ShoppingIntent } from '../types';
import { formatINR, slugId } from '../util';

// ---------------------------------------------------------------------------
// Outfit / set composition.
//
// Takes ranked products and assembles complete looks that respect a hard budget
// ceiling. This is the part that turns "a list of products" into "a personal
// shopper did the work": it will drop a nice-to-have accessory or trade down a
// jacket to keep the total under the user's per-outfit budget.
//
// Generalises beyond clothing — a skincare "routine" is composed the same way,
// because the slot specs come from the intent, not from a fashion hard-code.
// ---------------------------------------------------------------------------

const NAME_TEMPLATES: Record<string, string[]> = {
  travel: ['City Explorer', 'Scenic Day', 'Travel Day', 'Evening In Town', 'Easy Layers'],
  work: ['Monday Meeting', 'Desk to Dinner', 'Quiet Authority', 'Casual Friday'],
  wedding: ['Ceremony Look', 'Sangeet Night', 'Day Function', 'Reception Look'],
  festive: ['Festive Day', 'Evening Celebration', 'Family Lunch'],
  gym: ['Strength Day', 'Cardio Day', 'Recovery Day'],
  party: ['Night Out', 'Cocktail Hour', 'After Dark'],
  casual: ['Weekend Easy', 'Coffee Run', 'Everyday Layers'],
  beach: ['Shoreline', 'Sunset Walk', 'Resort Day'],
};

const BEAUTY_NAMES = ['Morning Routine', 'Evening Routine', 'Weekly Reset'];

function outfitNames(intent: ShoppingIntent, count: number): string[] {
  if (intent.domain === 'beauty') return BEAUTY_NAMES.slice(0, count);
  const pool = NAME_TEMPLATES[intent.occasion ?? 'casual'] ?? NAME_TEMPLATES.casual;
  const prefix = intent.destination ? `${intent.destination} ` : '';
  return Array.from({ length: count }, (_, i) => `${prefix}${pool[i % pool.length]}`);
}

function budgetFor(intent: ShoppingIntent): number | undefined {
  if (intent.budgetPerOutfit) return intent.budgetPerOutfit;
  if (intent.mode === 'outfits' && intent.budgetTotal && intent.itemCount) {
    return Math.floor(intent.budgetTotal / Math.max(1, intent.itemCount));
  }
  if (intent.mode === 'outfits' && intent.budgetTotal) return intent.budgetTotal;
  return undefined;
}

/**
 * Groups products into the slots they could fill.
 *
 * A product is eligible for the spec that surfaced it AND for any spec of the
 * same category — a knit sweater fills the "top" slot no matter which query
 * found it. Being generous here is what lets the composer still build a
 * complete look after deduplication has collapsed a product to a single origin.
 */
function bySpec(products: Product[], specs: IntentSlotSpec[]): Map<string, Product[]> {
  const map = new Map<string, Product[]>();
  specs.forEach((s) => map.set(s.id, []));
  for (const p of products) {
    // Category always wins: a moisturiser can never fill the "jacket" slot just
    // because a jacket query happened to surface it.
    const eligible = p.slot
      ? specs.filter((s) => s.slot === p.slot)
      : specs.filter((s) => s.id === p.foundForSpec);
    for (const spec of eligible) map.get(spec.id)!.push(p);
  }
  for (const [k, list] of map) {
    map.set(k, list.slice().sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0)));
  }
  return map;
}

/** Cheapest available item for a spec, used for budget reservation. */
function cheapest(list: Product[]): number {
  return list.length ? Math.min(...list.map((p) => p.price)) : 0;
}

type Attempt = { items: Product[]; total: number; score: number; skipped: string[] };

function buildOne(
  specs: IntentSlotSpec[],
  pools: Map<string, Product[]>,
  used: Set<string>,
  budget: number | undefined,
): Attempt | null {
  const required = specs.filter((s) => s.required);
  const optional = specs.filter((s) => !s.required);

  const items: Product[] = [];
  const skipped: string[] = [];
  let total = 0;

  // Required slots first, most budget-hungry first, reserving enough for the rest.
  const ordered = [...required].sort((a, b) => b.budgetShare - a.budgetShare);
  for (let i = 0; i < ordered.length; i++) {
    const spec = ordered[i];
    const pool = (pools.get(spec.id) ?? []).filter((p) => !used.has(p.id));
    if (!pool.length) {
      skipped.push(spec.label.toLowerCase());
      continue;
    }

    const remainingSpecs = ordered.slice(i + 1);
    const reserve = remainingSpecs.reduce((s, r) => s + cheapest((pools.get(r.id) ?? []).filter((p) => !used.has(p.id))), 0);
    const ceiling = budget !== undefined ? budget - total - reserve : Infinity;

    const affordable = pool.filter((p) => p.price <= ceiling);
    const pick = affordable[0] ?? (budget === undefined ? pool[0] : undefined);
    if (!pick) {
      skipped.push(spec.label.toLowerCase());
      continue;
    }

    items.push(pick);
    total += pick.price;
    used.add(pick.id);
  }

  if (items.length < Math.max(1, Math.min(2, required.length))) return null;

  // Optional slots only if there is genuine room left.
  for (const spec of optional) {
    if (budget !== undefined && total >= budget * 0.92) break;
    const pool = (pools.get(spec.id) ?? []).filter((p) => !used.has(p.id));
    const headroom = budget !== undefined ? budget - total : Infinity;
    const pick = pool.find((p) => p.price <= headroom);
    if (!pick) continue;
    items.push(pick);
    total += pick.price;
    used.add(pick.id);
  }

  if (!items.length) return null;

  const score = items.reduce((s, p) => s + (p.match?.score ?? 0), 0) / items.length;
  // Keep the visual order natural: outerwear → top → bottom → shoes → extras.
  const ORDER = ['outerwear', 'dress', 'top', 'bottom', 'innerwear', 'footwear', 'bag', 'accessory', 'beauty', 'gadget', 'other'];
  items.sort((a, b) => ORDER.indexOf(a.slot ?? 'other') - ORDER.indexOf(b.slot ?? 'other'));

  return { items, total, score, skipped };
}

export function composeOutfits(
  products: Product[],
  intent: ShoppingIntent,
  count = intent.itemCount ?? 3,
): Outfit[] {
  if (intent.mode !== 'outfits' || !intent.slots.length) return [];

  const budget = budgetFor(intent);
  const pools = bySpec(products, intent.slots);
  const used = new Set<string>();
  const names = outfitNames(intent, count);
  const outfits: Outfit[] = [];

  for (let i = 0; i < count; i++) {
    const attempt = buildOne(intent.slots, pools, used, budget);
    if (!attempt) break;
    const withinBudget = budget === undefined || attempt.total <= budget;
    outfits.push({
      id: slugId('outfit', intent.rawQuery.slice(0, 24), i),
      name: names[i] ?? `Look ${i + 1}`,
      items: attempt.items,
      total: attempt.total,
      currency: intent.currency,
      matchScore: Math.round(attempt.score),
      withinBudget,
      budget,
      explanation: explainOutfit(attempt.items, attempt.total, intent, budget, withinBudget, attempt.skipped),
    });
  }

  return outfits;
}

export function explainOutfit(
  items: Product[],
  total: number,
  intent: ShoppingIntent,
  budget: number | undefined,
  withinBudget: boolean,
  skipped: string[] = [],
): string {
  const parts: string[] = [];
  const w = intent.weatherProfile;

  if (w?.layeringRequired && (w.cold || w.cool)) {
    const where = intent.destination ? intent.destination : 'your destination';
    const when = intent.travelMonths?.length
      ? intent.travelMonths.map((m) => m[0].toUpperCase() + m.slice(1)).join('/')
      : intent.season?.toLowerCase();
    parts.push(`${where} can be cool${when ? ` in ${when}` : ''}, so this look prioritises layering you can add and remove through the day`);
  } else if (w?.hot) {
    parts.push('Built around breathable, lightweight pieces for hot weather');
  } else if (intent.occasion === 'work') {
    parts.push('A tailored, meeting-ready combination that still works after hours');
  } else if (intent.domain === 'beauty') {
    parts.push('A complete routine — cleanse, treat, moisturise and protect');
  } else if (intent.occasion) {
    parts.push(`Put together for ${intent.occasion}`);
  } else {
    parts.push('A complete, wearable combination');
  }

  if (budget) {
    parts.push(
      withinBudget
        ? `and it lands at ${formatINR(total)}, inside your ${formatINR(budget)} budget`
        : `— note this comes to ${formatINR(total)}, above your ${formatINR(budget)} budget, because nothing cheaper matched well enough`,
    );
  } else {
    parts.push(`totalling ${formatINR(total)}`);
  }

  if (intent.colors?.length) parts.push(`in the ${intent.colors.slice(0, 2).join(' and ')} palette you asked for`);
  else if (items.length >= 3) parts.push('in colours that work together');

  let sentence = parts.join(', ').replace(/,\s—/, ' —') + '.';

  // Be explicit when the budget forced a piece to be dropped, rather than
  // quietly returning an incomplete look.
  if (skipped.length && budget) {
    sentence += ` I left out the ${skipped.slice(0, 2).join(' and ')} — nothing in range fitted alongside the rest without pushing past ${formatINR(budget)}.`;
  } else if (skipped.length) {
    sentence += ` No ${skipped.slice(0, 2).join(' or ')} matched well enough to include.`;
  }

  return sentence;
}
