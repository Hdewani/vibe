import { listOffers } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/offers/all — every offer including inactive ones, for the admin
 * dashboard. The public /api/offers endpoint only ever returns offers the
 * current user is actually eligible for.
 */
export async function GET() {
  return Response.json({ offers: await listOffers(true) });
}
