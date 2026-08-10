import { llmAvailable, llmJson } from '../llm/client';
import type { ShoppingIntent, UserProfile } from '../types';
import { planSlots } from './slots';

// ---------------------------------------------------------------------------
// LLM refinement of the deterministic intent.
//
// The model is asked to *fill gaps and correct* the rule-based parse, not to
// replace it. Anything the model returns is validated and clamped before use,
// and numeric budgets from the deterministic parser win unless the model has a
// value where the parser had none.
// ---------------------------------------------------------------------------

type LlmIntentShape = {
  destination?: string | null;
  travel_months?: string[] | null;
  season?: string | null;
  weather_profile?: {
    cold?: boolean; cool?: boolean; hot?: boolean; humid?: boolean;
    rain_possible?: boolean; snow_possible?: boolean; layering_required?: boolean;
    temp_range_c?: [number, number] | null; note?: string | null;
  } | null;
  occasion?: string | null;
  trip_type?: string | null;
  gender?: string | null;
  age_range?: string | null;
  style?: string[] | null;
  size?: string | null;
  budget_per_item?: number | null;
  budget_per_outfit?: number | null;
  budget_total?: number | null;
  currency?: string | null;
  item_count?: number | null;
  category?: string | null;
  domain?: string | null;
  colors?: string[] | null;
  avoid_colors?: string[] | null;
  brands?: string[] | null;
  exclude_brands?: string[] | null;
  constraints?: string[] | null;
  mode?: 'outfits' | 'products' | null;
  search_queries?: { label: string; slot: string; queries: string[]; required?: boolean; budget_share?: number }[] | null;
};

const SYSTEM = `You are Vibe's shopping intent parser for the Indian market.
You convert a shopper's natural-language request into structured shopping requirements.

Rules:
- Return ONLY a JSON object. No prose.
- Never invent a budget, size, or gender the user did not imply. Use null when unknown.
- Infer weather/season only from a named destination and time of year, using real climate knowledge.
- "mode" is "outfits" when the user wants composed looks/routines/sets of several complementary items; "products" when they want individual items ranked.
- search_queries must be short, literal e-commerce search phrases an Indian shopper would type (e.g. "women lightweight puffer jacket"), NOT sentences. 3-6 groups, 2-4 queries each.
- slot must be one of: outerwear, top, bottom, dress, footwear, accessory, innerwear, bag, beauty, gadget, other.
- budget_share values across groups should sum to roughly 1.
- Currency defaults to INR for Indian shoppers.`;

function coerceGender(v: string | null | undefined): ShoppingIntent['gender'] {
  if (!v) return undefined;
  const s = v.toLowerCase();
  if (s.startsWith('w') || s.startsWith('f')) return 'women';
  if (s.startsWith('m')) return 'men';
  if (s.startsWith('k') || s.startsWith('c')) return 'kids';
  if (s.startsWith('u')) return 'unisex';
  return undefined;
}

const VALID_SLOTS = ['outerwear','top','bottom','dress','footwear','accessory','innerwear','bag','beauty','gadget','other'];
const VALID_DOMAINS = ['fashion','beauty','footwear','accessories','electronics','gifting','home','general'];

const posNum = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined;

const strArr = (v: unknown): string[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim());
  return out.length ? out.slice(0, 12) : undefined;
};

/**
 * Merges an LLM parse into the deterministic base intent.
 * Exported separately from the network call so it can be unit-tested offline.
 */
export function mergeLlmIntent(base: ShoppingIntent, llm: LlmIntentShape | null): ShoppingIntent {
  if (!llm) return base;
  const merged: ShoppingIntent = { ...base };

  merged.destination = base.destination ?? (llm.destination || undefined);
  merged.travelMonths = base.travelMonths ?? strArr(llm.travel_months);
  merged.season = base.season ?? (llm.season || undefined);
  merged.occasion = base.occasion ?? (llm.occasion || undefined);
  merged.tripType = base.tripType ?? (llm.trip_type || undefined);
  merged.gender = base.gender ?? coerceGender(llm.gender);
  merged.ageRange = base.ageRange ?? (llm.age_range || undefined);
  merged.style = base.style ?? strArr(llm.style);
  merged.size = base.size ?? (llm.size ? String(llm.size).toUpperCase() : undefined);
  merged.itemCount = base.itemCount ?? posNum(llm.item_count);
  merged.category = llm.category || base.category;
  merged.colors = base.colors ?? strArr(llm.colors);
  merged.avoidColors = base.avoidColors ?? strArr(llm.avoid_colors);
  merged.brands = base.brands ?? strArr(llm.brands);
  merged.excludeBrands = base.excludeBrands ?? strArr(llm.exclude_brands);
  merged.constraints = strArr(llm.constraints) ?? base.constraints;

  if (llm.domain && VALID_DOMAINS.includes(llm.domain) && base.domain === 'general') {
    merged.domain = llm.domain as ShoppingIntent['domain'];
  }
  if (llm.mode === 'outfits' || llm.mode === 'products') merged.mode = llm.mode;

  // Budgets: deterministic parse wins when present (it reads the literal text).
  merged.budgetPerItem = base.budgetPerItem ?? posNum(llm.budget_per_item);
  merged.budgetPerOutfit = base.budgetPerOutfit ?? posNum(llm.budget_per_outfit);
  merged.budgetTotal = base.budgetTotal ?? posNum(llm.budget_total);

  const wp = llm.weather_profile;
  if (wp && !base.weatherProfile) {
    merged.weatherProfile = {
      cold: wp.cold ?? undefined,
      cool: wp.cool ?? undefined,
      hot: wp.hot ?? undefined,
      humid: wp.humid ?? undefined,
      rainPossible: wp.rain_possible ?? undefined,
      snowPossible: wp.snow_possible ?? undefined,
      layeringRequired: wp.layering_required ?? undefined,
      tempRangeC:
        Array.isArray(wp.temp_range_c) && wp.temp_range_c.length === 2 && wp.temp_range_c.every((n) => typeof n === 'number')
          ? [wp.temp_range_c[0], wp.temp_range_c[1]]
          : undefined,
      note: wp.note ?? undefined,
    };
  } else if (wp?.note && merged.weatherProfile && !merged.weatherProfile.note) {
    merged.weatherProfile = { ...merged.weatherProfile, note: wp.note };
  }

  // Slots: prefer the model's expansion when it is well-formed, since it
  // generalises to categories our rule table doesn't cover.
  const groups = llm.search_queries?.filter((gp) => gp && Array.isArray(gp.queries) && gp.queries.length);
  if (groups?.length) {
    const counts: Record<string, number> = {};
    merged.slots = groups.slice(0, 7).map((gp) => {
      const slot = VALID_SLOTS.includes(String(gp.slot)) ? (gp.slot as ShoppingIntent['slots'][number]['slot']) : 'other';
      counts[slot] = (counts[slot] ?? 0) + 1;
      return {
        id: `${slot}-${counts[slot]}`,
        label: String(gp.label ?? slot).slice(0, 40),
        slot,
        required: gp.required !== false,
        budgetShare: typeof gp.budget_share === 'number' && gp.budget_share > 0 ? gp.budget_share : 1 / groups.length,
        queries: gp.queries.filter((q) => typeof q === 'string' && q.trim().length > 2).map((q) => q.trim().slice(0, 90)).slice(0, 4),
      };
    }).filter((s) => s.queries.length);
  }
  if (!merged.slots.length) merged.slots = planSlots(merged);

  merged.parsedBy = 'llm+heuristic';
  merged.confidence = Math.min(1, base.confidence + 0.2);
  return merged;
}

export async function refineIntentWithLlm(base: ShoppingIntent, profile?: UserProfile): Promise<ShoppingIntent> {
  if (!llmAvailable()) return base;

  const profileNote = profile
    ? `Saved shopper profile (use only to fill gaps, never to override the request): ${JSON.stringify({
        gender: profile.gender,
        ageRange: profile.ageRange,
        styles: profile.styles,
        typicalBudget: profile.typicalBudget,
        preferredBrands: profile.preferredBrands,
        avoidBrands: profile.avoidBrands,
        sizes: profile.sizes,
      })}`
    : 'No saved shopper profile.';

  const llm = await llmJson<LlmIntentShape>([
    { role: 'system', content: SYSTEM },
    {
      role: 'user',
      content: `Shopper request: "${base.rawQuery}"

${profileNote}

Our deterministic parser already extracted (may be incomplete or wrong):
${JSON.stringify(
  {
    destination: base.destination,
    travel_months: base.travelMonths,
    season: base.season,
    occasion: base.occasion,
    gender: base.gender,
    size: base.size,
    budget_per_item: base.budgetPerItem,
    budget_per_outfit: base.budgetPerOutfit,
    budget_total: base.budgetTotal,
    domain: base.domain,
    mode: base.mode,
    style: base.style,
  },
  null,
  1,
)}

Return the corrected, complete structured intent with search_queries.`,
    },
  ]);

  return mergeLlmIntent(base, llm);
}
