import { track } from '@/lib/analytics';
import { compareProducts } from '@/lib/buying';
import { jsonError, rateLimit, userIdFrom } from '@/lib/http';
import type { Product } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/compare — side-by-side comparison of the products the user picked.
 *
 * The Vibe Pick is chosen on match score and effective price only. Sponsorship
 * is not an input; a sponsored product can win only on merit.
 */
export async function POST(req: Request) {
  const limit = rateLimit(req, 60);
  if (!limit.ok) return jsonError('Too many requests.', 429);

  let body: { products?: Product[]; userId?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonError('Invalid JSON body');
  }

  const products = Array.isArray(body.products) ? body.products.slice(0, 4) : [];
  if (products.length < 2) return jsonError('Pick at least two products to compare.');
  if (products.some((p) => !p || typeof p.price !== 'number' || !p.productUrl)) {
    return jsonError('One of the products is malformed.');
  }

  await track('compare_opened', { position: products.length }, undefined);
  void userIdFrom(body.userId);

  return Response.json(compareProducts(products));
}
