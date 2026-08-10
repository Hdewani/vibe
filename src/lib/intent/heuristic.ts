import type {
  Gender,
  IntentDomain,
  ShoppingIntent,
  StylePreference,
  UserProfile,
  WeatherProfile,
} from '../types';
import { tokenize, unique } from '../util';
import {
  CLIMATE_TABLE,
  COLORS,
  DOMAIN_HINTS,
  GENDER_TERMS,
  MONTHS,
  MONTH_ALIASES,
  OCCASIONS,
  SEASON_BY_MONTH_NORTH,
  SIZE_TOKENS,
  SLOT_KEYWORDS,
  STYLE_SYNONYMS,
} from './lexicon';
import { planSlots } from './slots';

// ---------------------------------------------------------------------------
// Deterministic intent parser.
//
// This is not a "fallback" in the weak sense — it is the floor of the system.
// The LLM layer refines it, but Vibe must produce a usable structured intent
// with zero API keys configured, and the results here are what the automated
// tests assert against.
// ---------------------------------------------------------------------------

const COMPOSITION_WORDS = [
  'outfit','outfits','wardrobe','look','looks','routine','kit','set','sets','edit',
  'capsule','ensemble','fit','fits','combo',
];

const TOTAL_BUDGET_WORDS = ['total','altogether','in all','combined','overall','budget of','all together'];
const PER_UNIT_WORDS = ['each','per outfit','per look','per set','apiece','per piece','per item','a piece'];

/** Parses "3,000", "3k", "10 k", "₹2.5k", "5 thousand", "1 lakh". */
export function parseAmount(raw: string): number | null {
  const s = raw.toLowerCase().replace(/[₹,\s]/g, '');
  const m = s.match(/^(?:rs\.?|inr|\$|£|€)?(\d+(?:\.\d+)?)(k|thousand|lakh|lac|l)?$/);
  if (!m) return null;
  let value = parseFloat(m[1]);
  if (!Number.isFinite(value)) return null;
  const unit = m[2];
  if (unit === 'k' || unit === 'thousand') value *= 1000;
  else if (unit === 'lakh' || unit === 'lac' || unit === 'l') value *= 100000;
  return Math.round(value);
}

export type BudgetParse = {
  perItem?: number;
  perOutfit?: number;
  total?: number;
  min?: number;
  currency: string;
};

const AMOUNT_RE =
  /(?:₹|rs\.?|inr|\$|£|€)\s?(\d[\d,]*(?:\.\d+)?)\s?(k|thousand|lakh|lac)?|(\d[\d,]*(?:\.\d+)?)\s?(k|thousand|lakh|lac)\b|\b(\d{3,7})\b(?!\s?(?:ml|gm|g|mg|am|pm))/gi;

export function parseBudget(query: string, composition: boolean): BudgetParse {
  const q = query.toLowerCase();
  const currency = /\$|usd/.test(q) ? 'USD' : /£|gbp/.test(q) ? 'GBP' : /€|eur/.test(q) ? 'EUR' : 'INR';

  const found: { value: number; index: number }[] = [];
  for (const m of q.matchAll(AMOUNT_RE)) {
    const numeric = m[1] ?? m[3] ?? m[5];
    const unit = m[2] ?? m[4] ?? '';
    if (!numeric) continue;
    // Ignore years and month-like numbers that are clearly not prices.
    if (!unit && /^(19|20)\d{2}$/.test(numeric.replace(/,/g, ''))) continue;
    const value = parseAmount(numeric + unit);
    if (value === null || value < 50) continue;
    found.push({ value, index: m.index ?? 0 });
  }
  if (!found.length) return { currency };

  // "between 2000 and 5000" / "2000-5000"
  const range = q.match(
    /(?:between\s+)?(?:₹|rs\.?|inr)?\s?(\d[\d,]*(?:k|thousand)?)\s*(?:-|–|to|and)\s*(?:₹|rs\.?|inr)?\s?(\d[\d,]*(?:k|thousand)?)/i,
  );
  if (range) {
    const lo = parseAmount(range[1]);
    const hi = parseAmount(range[2]);
    if (lo !== null && hi !== null && hi > lo && hi >= 200) {
      return composition ? { perOutfit: hi, min: lo, currency } : { perItem: hi, min: lo, currency };
    }
  }

  const cap = found.reduce((a, b) => (b.value > a.value ? b : a));
  const window = q.slice(Math.max(0, cap.index - 40), cap.index + 40);

  const isPerUnit = PER_UNIT_WORDS.some((w) => window.includes(w) || q.includes(w));
  const isTotal = TOTAL_BUDGET_WORDS.some((w) => window.includes(w) || q.includes(w));

  if (composition) {
    if (isTotal && !isPerUnit) return { total: cap.value, currency };
    return { perOutfit: cap.value, currency };
  }
  if (isTotal) return { total: cap.value, currency };
  return { perItem: cap.value, currency };
}

export function parseGender(query: string, profile?: UserProfile): Gender | undefined {
  const tokens = new Set(tokenize(query));
  const scores: Record<string, number> = {};
  (Object.keys(GENDER_TERMS) as Gender[]).forEach((g) => {
    scores[g] = GENDER_TERMS[g].filter((t) => tokens.has(t) || query.toLowerCase().includes(t)).length;
  });
  const best = (Object.entries(scores) as [Gender, number][])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])[0];
  if (best) return best[0];
  return profile?.gender;
}

export function parseSize(query: string): string | undefined {
  const m = query.match(/\bsize\s*[:\-]?\s*([a-z0-9]{1,4})\b/i);
  if (m) {
    const v = m[1].toLowerCase();
    if (SIZE_TOKENS.includes(v) || /^\d{1,3}$/.test(v)) return v.toUpperCase();
  }
  const standalone = query.match(/\b(xxs|xs|xxl|xxxl|2xl|3xl)\b/i);
  if (standalone) return standalone[1].toUpperCase();
  // Bare "M"/"L"/"S" only when adjacent to a size cue, to avoid false positives.
  const cued = query.match(/\b(?:i(?:'m| am)?\s+(?:a\s+)?|wear\s+(?:a\s+)?)(xs|s|m|l|xl)\b/i);
  if (cued) return cued[1].toUpperCase();
  return undefined;
}

export function parseMonths(query: string): string[] {
  const q = query.toLowerCase();
  const out: string[] = [];
  for (const m of MONTHS) if (q.includes(m)) out.push(m);
  for (const [alias, full] of Object.entries(MONTH_ALIASES)) {
    if (new RegExp(`\\b${alias}\\b`).test(q) && !out.includes(full)) out.push(full);
  }
  // Always return in calendar order, however the user wrote them.
  return unique(out).sort((a, b) => MONTHS.indexOf(a) - MONTHS.indexOf(b));
}

export function parseDestination(query: string): { destination?: string; climate?: WeatherProfile; monthIdx: number[] } {
  const q = query.toLowerCase();
  const months = parseMonths(query);
  const monthIdx = months.map((m) => MONTHS.indexOf(m)).filter((i) => i >= 0);

  for (const entry of CLIMATE_TABLE) {
    const hit = entry.match.find((place) => new RegExp(`\\b${place.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(q));
    if (hit) {
      const idx = monthIdx.length ? monthIdx : [new Date().getMonth()];
      return {
        destination: hit.replace(/\b\w/g, (c) => c.toUpperCase()),
        climate: entry.profile(idx),
        monthIdx: idx,
      };
    }
  }
  return { monthIdx };
}

export function parseColors(query: string): { colors: string[]; avoid: string[] } {
  const q = query.toLowerCase();
  const colors: string[] = [];
  const avoid: string[] = [];
  for (const c of COLORS) {
    const re = new RegExp(`\\b${c}\\b`);
    if (!re.test(q)) continue;
    const idx = q.search(re);
    const before = q.slice(Math.max(0, idx - 34), idx);
    const negated = /(no|not|avoid|without|except|hate|don'?t like|dislike|skip|other than|apart from|anything but)\s*(the\s*)?[a-z\s]*$/.test(before);
    if (negated) avoid.push(c);
    else colors.push(c);
  }
  return { colors: unique(colors), avoid: unique(avoid) };
}

export function parseStyles(query: string, profile?: UserProfile): StylePreference[] {
  const q = query.toLowerCase();
  const hits: StylePreference[] = [];
  for (const [style, syns] of Object.entries(STYLE_SYNONYMS) as [StylePreference, string[]][]) {
    if (syns.some((s) => q.includes(s))) hits.push(style);
  }
  if (hits.length) return unique(hits);
  return profile?.styles ?? [];
}

export function parseOccasion(query: string): string | undefined {
  const q = query.toLowerCase();
  let best: { key: string; score: number } | undefined;
  for (const [key, terms] of Object.entries(OCCASIONS)) {
    const score = terms.filter((t) => q.includes(t)).length;
    if (score && (!best || score > best.score)) best = { key, score };
  }
  return best?.key;
}

export function parseDomain(query: string): IntentDomain {
  const q = query.toLowerCase();
  const scores: [IntentDomain, number][] = (Object.keys(DOMAIN_HINTS) as IntentDomain[]).map((d) => [
    d,
    DOMAIN_HINTS[d].filter((t) => q.includes(t)).length,
  ]);
  scores.sort((a, b) => b[1] - a[1]);
  // Gifting is a framing, not a category: only pick it if nothing else is strong.
  const top = scores.filter(([, n]) => n > 0);
  if (!top.length) return 'general';
  const nonGifting = top.filter(([d]) => d !== 'gifting');
  if (top[0][0] === 'gifting' && nonGifting.length && nonGifting[0][1] >= top[0][1]) return nonGifting[0][0];
  return top[0][0];
}

export function parseItemCount(query: string, composition: boolean): number | undefined {
  const q = query.toLowerCase();
  const ranged = q.match(/\b(\d)\s*(?:-|–|to)\s*(\d)\s+(?:\w+\s+){0,3}?(outfit|look|set|product|item|piece)/);
  if (ranged) return Math.max(Number(ranged[1]), Number(ranged[2]));
  const single = q.match(/\b(\d{1,2})\s+(?:\w+\s+){0,3}?(outfit|look|set|product|item|piece)s?\b/);
  if (single) {
    const n = Number(single[1]);
    if (n >= 1 && n <= 12) return n;
  }
  const words: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6 };
  for (const [w, n] of Object.entries(words)) {
    if (new RegExp(`\\b${w}\\s+(\\w+\\s+){0,2}?(outfit|look|set)`).test(q)) return n;
  }
  return composition ? 3 : undefined;
}

const BRAND_HINT_RE =
  /\b(?:from|by|only|prefer(?:ably)?|brand[s]?\s*(?:like)?)\s+((?:[A-Z][\w&'.]*|D2C|d2c)(?:\s+(?:[A-Z][\w&'.]*|&))*)/g;
const BRAND_EXCLUDE_RE =
  /\b(?:not|no|avoid|except|without|don'?t\s+want|excluding|other\s+than)\s+((?:[A-Z][\w&'.]*)(?:\s+[A-Z][\w&'.]*)*)/g;

export function parseBrands(query: string): { brands: string[]; exclude: string[] } {
  const brands: string[] = [];
  const exclude: string[] = [];
  for (const m of query.matchAll(BRAND_HINT_RE)) {
    const v = m[1].trim();
    if (v.length > 1 && !/^(the|and|my|me|india|indian)$/i.test(v)) brands.push(v);
  }
  for (const m of query.matchAll(BRAND_EXCLUDE_RE)) {
    const v = m[1].trim();
    if (v.length > 1) exclude.push(v);
  }
  return { brands: unique(brands), exclude: unique(exclude) };
}

const SPECIFIC_BEAUTY_NOUNS = ['serum','sunscreen','moisturiser','moisturizer','cleanser','face wash','toner','lipstick','foundation','kajal','mascara','shampoo','conditioner','hair oil','perfume','fragrance','spf'];

function detectComposition(query: string, domain: IntentDomain): boolean {
  const q = query.toLowerCase();
  if (COMPOSITION_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(q))) return true;
  // "outfits for X" implied by asking for several fashion items.
  if (domain === 'fashion' && /\b(\d|two|three|four)\b/.test(q)) return true;
  // "skincare for oily skin" means a regimen, not one bottle — unless the user
  // named a specific product type.
  if (domain === 'beauty' && /\bskin\s?care\b|\bregimen\b|\bhaircare\b|\bhair\s?care\b/.test(q)) {
    return !SPECIFIC_BEAUTY_NOUNS.some((n) => q.includes(n));
  }
  return false;
}

function seasonFor(monthIdx: number[]): string | undefined {
  if (!monthIdx.length) return undefined;
  const names = unique(monthIdx.map((i) => SEASON_BY_MONTH_NORTH[i]).filter(Boolean));
  return names.join(' / ');
}

function describeCategory(domain: IntentDomain, gender?: Gender): string {
  const g = gender === 'women' ? "Women's" : gender === 'men' ? "Men's" : gender === 'kids' ? "Kids'" : '';
  const base: Record<IntentDomain, string> = {
    fashion: 'clothing',
    beauty: 'beauty & skincare',
    footwear: 'footwear',
    accessories: 'accessories',
    electronics: 'electronics',
    gifting: 'gifting',
    home: 'home',
    general: 'products',
  };
  return [g, base[domain]].filter(Boolean).join(' ').replace(/^\w/, (c) => c.toUpperCase());
}

export function heuristicIntent(rawQuery: string, profile?: UserProfile): ShoppingIntent {
  const domain = parseDomain(rawQuery);
  const composition = detectComposition(rawQuery, domain);
  const gender = parseGender(rawQuery, profile);
  const budget = parseBudget(rawQuery, composition);
  const { destination, climate, monthIdx } = parseDestination(rawQuery);
  const months = parseMonths(rawQuery);
  const { colors, avoid } = parseColors(rawQuery);
  const { brands, exclude } = parseBrands(rawQuery);
  const styles = parseStyles(rawQuery, profile);
  const occasion = parseOccasion(rawQuery);
  const size = parseSize(rawQuery);
  const itemCount = parseItemCount(rawQuery, composition);

  const explicitSlots = (Object.keys(SLOT_KEYWORDS) as (keyof typeof SLOT_KEYWORDS)[]).filter((slot) =>
    SLOT_KEYWORDS[slot].some((k) => new RegExp(`\\b${k.replace(/[-]/g, '\\-')}s?\\b`).test(rawQuery.toLowerCase())),
  );

  const intent: ShoppingIntent = {
    rawQuery,
    destination,
    travelMonths: months.length ? months : undefined,
    season: seasonFor(monthIdx),
    weatherProfile: climate,
    occasion: occasion ?? (destination ? 'travel' : undefined),
    tripType: destination ? 'leisure travel' : undefined,
    gender,
    ageRange: profile?.ageRange,
    style: styles.length ? styles : undefined,
    size: size ?? profile?.sizes?.top,
    currency: budget.currency,
    budgetPerItem: budget.perItem,
    budgetPerOutfit: budget.perOutfit,
    budgetTotal: budget.total,
    itemCount,
    category: describeCategory(domain, gender),
    domain,
    colors: colors.length ? colors : undefined,
    avoidColors: unique([...avoid, ...(profile?.avoidColors ?? [])]).length
      ? unique([...avoid, ...(profile?.avoidColors ?? [])])
      : undefined,
    brands: unique([...brands, ...(profile?.preferredBrands ?? [])]).length
      ? unique([...brands, ...(profile?.preferredBrands ?? [])])
      : undefined,
    excludeBrands: unique([...exclude, ...(profile?.avoidBrands ?? [])]).length
      ? unique([...exclude, ...(profile?.avoidBrands ?? [])])
      : undefined,
    constraints: undefined,
    mode: composition ? 'outfits' : 'products',
    slots: [],
    keywords: tokenize(rawQuery),
    parsedBy: 'heuristic',
    confidence: 0,
  };

  intent.slots = planSlots(intent, explicitSlots);
  intent.confidence = scoreConfidence(intent);
  return intent;
}

function scoreConfidence(i: ShoppingIntent): number {
  let signals = 0;
  const checks = [
    i.gender, i.budgetPerItem ?? i.budgetPerOutfit ?? i.budgetTotal, i.occasion,
    i.destination, i.style?.length, i.size, i.colors?.length, i.domain !== 'general',
    i.slots.length > 0,
  ];
  checks.forEach((c) => { if (c) signals += 1; });
  return Math.min(1, signals / 7);
}
