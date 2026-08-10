// Small dependency-free helpers used across the pipeline.

export function nowIso(): string {
  return new Date().toISOString();
}

export function slugId(...parts: (string | number | undefined)[]): string {
  return parts
    .filter((p) => p !== undefined && p !== null && p !== '')
    .join(':')
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 180);
}

export function hash(input: string): string {
  // FNV-1a — deterministic, tiny, sufficient for cache keys and ids.
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function clamp(n: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, n));
}

export function unique<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

export function stripHtml(html: string | undefined | null): string {
  if (!html) return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Merchant descriptions are quoted only as a short excerpt, never in full. */
export function excerpt(text: string, maxChars = 320): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  const cut = clean.slice(0, maxChars);
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(', '));
  return (lastStop > 120 ? cut.slice(0, lastStop) : cut).trimEnd() + '…';
}

const STOPWORDS = new Set([
  'a','an','and','are','as','at','be','but','by','for','from','i','in','is','it','me','my','of',
  'on','or','that','the','to','under','want','with','need','looking','find','please','some',
  'get','buy','shop','shopping','something','would','like','you','your','can','vibe','around',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9₹%+.\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/** Jaccard-ish overlap weighted toward the query side. */
export function overlapScore(queryTokens: string[], docTokens: string[]): number {
  if (!queryTokens.length) return 0;
  const doc = new Set(docTokens);
  let hits = 0;
  for (const q of queryTokens) {
    if (doc.has(q)) hits += 1;
    else if ([...doc].some((d) => d.startsWith(q) || q.startsWith(d))) hits += 0.6;
  }
  return clamp(hits / queryTokens.length);
}

export function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (t) => t[0].toUpperCase() + t.slice(1).toLowerCase());
}

export function formatINR(n: number): string {
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

/** Promise with a hard timeout that never leaves a dangling rejection. */
export function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** Bounded-concurrency map that never rejects — failures come back as results. */
export async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let cursor = 0;
  const workers = new Array(Math.min(Math.max(1, limit), items.length || 1))
    .fill(0)
    .map(async () => {
      for (;;) {
        const i = cursor++;
        if (i >= items.length) return;
        try {
          results[i] = { status: 'fulfilled', value: await fn(items[i], i) };
        } catch (e) {
          results[i] = { status: 'rejected', reason: e };
        }
      }
    });
  await Promise.all(workers);
  return results;
}

export async function fetchJson<T>(
  url: string,
  opts: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 9000, ...rest } = opts;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...rest,
      signal: ctrl.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'VibeShoppingCopilot/0.1 (+https://vibe.shopping; product discovery)',
        ...(rest.headers ?? {}),
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`);
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('json')) {
      throw new Error(`Expected JSON from ${new URL(url).host}, got "${ct.split(';')[0]}"`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}
