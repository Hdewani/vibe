/**
 * Shared helpers for turning provider payloads into SearchHits.
 *
 * Rule enforced here: a price is only ever *read*, never inferred. If a
 * provider gives no parseable price the hit carries `price: undefined` and the
 * source adapter drops it rather than showing the user a made-up number.
 */

export function parsePrice(raw: unknown): { price?: number; currency?: string } {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return { price: raw, currency: 'INR' };
  if (typeof raw !== 'string') return {};
  const s = raw.trim();
  const currency = /₹|rs\.?|inr/i.test(s) ? 'INR' : /\$/.test(s) ? 'USD' : /£/.test(s) ? 'GBP' : /€/.test(s) ? 'EUR' : undefined;
  const m = s.match(/(\d[\d,]*(?:\.\d{1,2})?)/);
  if (!m) return { currency };
  const n = parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return { currency };
  return { price: Math.round(n), currency: currency ?? 'INR' };
}

/** Pulls a price out of a text snippet, e.g. "... ₹1,299 MRP ₹2,499 ...". */
export function priceFromSnippet(snippet: string | undefined): { price?: number; mrp?: number } {
  if (!snippet) return {};
  const matches = [...snippet.matchAll(/(?:₹|rs\.?\s?|inr\s?)(\d[\d,]*)/gi)]
    .map((m) => parseFloat(m[1].replace(/,/g, '')))
    .filter((n) => Number.isFinite(n) && n >= 49 && n <= 1000000);
  if (!matches.length) return {};
  const price = Math.min(...matches);
  const mrp = matches.length > 1 ? Math.max(...matches) : undefined;
  return { price: Math.round(price), mrp: mrp && mrp > price ? Math.round(mrp) : undefined };
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function num(v: unknown): number | undefined {
  const n = typeof v === 'string' ? parseFloat(v.replace(/[^\d.]/g, '')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
