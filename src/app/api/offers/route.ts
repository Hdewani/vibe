import { jsonError, rateLimit, userIdFrom } from '@/lib/http';
import { expiryLabel, isUrgent, PROVIDER_LABEL } from '@/lib/offers/eligibility';
import { eligibleOffers, selectOffer, type OfferSlot } from '@/lib/offers/select';
import type { Offer } from '@/lib/offers/types';
import { getOfferState, listOffers, upsertOffer, deleteOffer } from '@/lib/store';
import type { ShoppingIntent } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_SLOTS: OfferSlot[] = ['homepage', 'results', 'product', 'wishlist', 'compare'];

/**
 * GET /api/offers — the offer(s) relevant to this user right now.
 *
 * Returns `featured: null` when nothing is genuinely relevant. An empty slot is
 * better than a coupon nobody can use.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = userIdFrom(url.searchParams.get('userId'));
  const slotParam = url.searchParams.get('slot') as OfferSlot | null;
  const slot: OfferSlot = slotParam && VALID_SLOTS.includes(slotParam) ? slotParam : 'homepage';

  const [offers, user] = await Promise.all([listOffers(), getOfferState(userId)]);
  const featured = selectOffer(offers, { user, slot });
  const available = eligibleOffers(offers, user);

  const decorate = (o: Offer) => ({
    ...o,
    providerLabel: PROVIDER_LABEL[o.provider],
    expiryLabel: expiryLabel(o),
    urgent: isUrgent(o),
  });

  return Response.json({
    featured: featured ? decorate(featured) : null,
    available: available.map(decorate),
    user: { isNewUser: user.isNewUser, firstOrderOfferRedeemed: user.firstOrderOfferRedeemed },
  });
}

/**
 * POST /api/offers — create or update an offer (admin).
 *
 * In production this route sits behind admin auth; the MVP has no auth layer,
 * which is documented as a known limitation in the README.
 */
export async function POST(req: Request) {
  const limit = rateLimit(req, 40);
  if (!limit.ok) return jsonError('Too many requests.', 429);

  let body: Partial<Offer> & { id?: string };
  try {
    body = (await req.json()) as Partial<Offer>;
  } catch {
    return jsonError('Invalid JSON body');
  }

  if (!body.title || typeof body.title !== 'string') return jsonError('title is required');
  if (!body.kind) return jsonError('kind is required');
  if (!body.provider) return jsonError('provider is required — offers must disclose who funds them');

  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined);
  const list = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((s) => s.trim()).filter(Boolean).slice(0, 40) : undefined;
  const iso = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined);

  const offer: Offer = {
    id: body.id?.trim() || `offer-${Date.now().toString(36)}`,
    title: body.title.trim().slice(0, 120),
    description: typeof body.description === 'string' ? body.description.trim().slice(0, 400) : undefined,
    code: typeof body.code === 'string' && body.code.trim() ? body.code.trim().toUpperCase().slice(0, 24) : undefined,
    kind: body.kind,
    provider: body.provider,
    discountValue: num(body.discountValue),
    maxDiscount: num(body.maxDiscount),
    minimumOrderValue: num(body.minimumOrderValue),
    merchantIds: list(body.merchantIds),
    brandIds: list(body.brandIds),
    applicableCategories: list(body.applicableCategories),
    applicableProducts: list(body.applicableProducts),
    excludedBrands: list(body.excludedBrands),
    excludedCategories: list(body.excludedCategories),
    audience: body.audience ?? 'all',
    perUserLimit: num(body.perUserLimit),
    startAt: iso(body.startAt),
    expiresAt: iso(body.expiresAt),
    terms: typeof body.terms === 'string' ? body.terms.trim().slice(0, 600) : undefined,
    landingUrl: typeof body.landingUrl === 'string' && /^https?:\/\//.test(body.landingUrl) ? body.landingUrl : undefined,
    campaign: typeof body.campaign === 'string' ? body.campaign.trim().slice(0, 80) : undefined,
    sponsored: body.sponsored === true,
    isActive: body.isActive !== false,
  };

  return Response.json({ offer: await upsertOffer(offer) });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return jsonError('id is required');
  await deleteOffer(id);
  return Response.json({ ok: true });
}

/** Used by the intent-aware results header to re-pick an offer for a search. */
export async function PUT(req: Request) {
  let body: { userId?: unknown; intent?: ShoppingIntent; slot?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonError('Invalid JSON body');
  }
  const userId = userIdFrom(body.userId);
  const slot = VALID_SLOTS.includes(body.slot as OfferSlot) ? (body.slot as OfferSlot) : 'results';
  const [offers, user] = await Promise.all([listOffers(), getOfferState(userId)]);
  const featured = selectOffer(offers, { user, intent: body.intent, slot });
  return Response.json({
    featured: featured
      ? { ...featured, providerLabel: PROVIDER_LABEL[featured.provider], expiryLabel: expiryLabel(featured), urgent: isUrgent(featured) }
      : null,
  });
}
