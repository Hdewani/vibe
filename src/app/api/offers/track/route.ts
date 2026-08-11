import { track } from '@/lib/analytics';
import { jsonError, rateLimit, userIdFrom } from '@/lib/http';
import { getOffer, recordRedemption } from '@/lib/store';
import type { AnalyticsEvent } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED: AnalyticsEvent['type'][] = [
  'offer_impression',
  'offer_code_copied',
  'offer_merchant_click',
  'offer_redeemed',
];

/**
 * POST /api/offers/track — campaign funnel events.
 *
 * Impressions, copies and merchant clicks are things Vibe can observe directly.
 * Redemption is only recorded when a caller can actually confirm it (an
 * affiliate postback, for example) — the dashboard shows "not available"
 * otherwise rather than inferring a number.
 */
export async function POST(req: Request) {
  const limit = rateLimit(req, 120);
  if (!limit.ok) return jsonError('Too many events.', 429);

  let body: { type?: unknown; offerId?: unknown; userId?: unknown; source?: unknown; confirmed?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonError('Invalid JSON body');
  }

  const type = body.type as AnalyticsEvent['type'];
  if (!ALLOWED.includes(type)) return jsonError('Unsupported event type');

  const offerId = typeof body.offerId === 'string' ? body.offerId.slice(0, 80) : '';
  if (!offerId) return jsonError('offerId is required');

  const offer = await getOffer(offerId);
  if (!offer) return jsonError('Unknown offer', 404);

  await track(type, {
    offerId,
    campaign: offer.campaign ?? null,
    code: offer.code ?? null,
    provider: offer.provider,
    sponsored: offer.sponsored === true,
    source: typeof body.source === 'string' ? body.source.slice(0, 40) : null,
  });

  // Only a caller that can genuinely confirm a redemption may set this.
  if (type === 'offer_redeemed' && body.confirmed === true) {
    await recordRedemption(userIdFrom(body.userId), offerId, offer.kind === 'first_order');
  }

  return Response.json({ ok: true });
}
