import { track } from '@/lib/analytics';
import { jsonError, rateLimit } from '@/lib/http';
import type { AnalyticsEvent } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED: AnalyticsEvent['type'][] = [
  'product_viewed', 'product_clicked', 'source_clicked', 'wishlist_added', 'outfit_saved', 'search_refined',
];

/** Client-side event ingestion. Only whitelisted, non-identifying fields. */
export async function POST(req: Request) {
  const limit = rateLimit(req, 120);
  if (!limit.ok) return jsonError('Too many events.', 429);

  let body: { type?: unknown; searchId?: unknown; payload?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonError('Invalid JSON body');
  }

  const type = body.type as AnalyticsEvent['type'];
  if (!ALLOWED.includes(type)) return jsonError('Unsupported event type');

  const raw = (body.payload ?? {}) as Record<string, unknown>;
  const payload: AnalyticsEvent['payload'] = {};
  for (const key of ['source', 'brand', 'price', 'matchScore', 'listing', 'slot', 'position'] as const) {
    const v = raw[key];
    if (typeof v === 'string') payload[key] = v.slice(0, 60);
    else if (typeof v === 'number' || typeof v === 'boolean') payload[key] = v;
  }

  await track(type, payload, typeof body.searchId === 'string' ? body.searchId.slice(0, 80) : undefined);
  return Response.json({ ok: true });
}
