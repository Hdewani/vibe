import { track } from '@/lib/analytics';
import { jsonError, rateLimit, userIdFrom } from '@/lib/http';
import { ShopifyD2CSource } from '@/lib/sources/shopify';
import { addToWishlist, checkPriceDrops, listWishlist, priceHistory, removeFromWishlist } from '@/lib/store';
import type { Product } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = userIdFrom(url.searchParams.get('userId'));
  const entries = await listWishlist(userId);
  const withHistory = await Promise.all(
    entries.map(async (e) => ({ ...e, history: await priceHistory(e.product) })),
  );
  return Response.json({ entries: withHistory });
}

export async function POST(req: Request) {
  const limit = rateLimit(req, 60);
  if (!limit.ok) return jsonError('Too many requests.', 429);

  let body: { userId?: unknown; product?: Product; notifyOnPriceDrop?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonError('Invalid JSON body');
  }
  const product = body.product;
  if (!product || typeof product !== 'object' || !product.id || !product.productUrl || typeof product.price !== 'number') {
    return jsonError('A valid product is required.');
  }
  const userId = userIdFrom(body.userId);
  const entry = await addToWishlist(userId, product, body.notifyOnPriceDrop === true);
  await track('wishlist_added', { source: product.source, price: product.price });
  return Response.json({ entry });
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const userId = userIdFrom(url.searchParams.get('userId'));
  const productId = url.searchParams.get('productId');
  if (!productId) return jsonError('productId is required');
  await removeFromWishlist(userId, productId);
  return Response.json({ ok: true });
}

/** PATCH re-checks live prices for wishlisted items and reports real drops. */
export async function PATCH(req: Request) {
  const limit = rateLimit(req, 10);
  if (!limit.ok) return jsonError('Too many refresh requests.', 429);

  let body: { userId?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    body = {};
  }
  const userId = userIdFrom(body.userId);
  const shopify = new ShopifyD2CSource();

  const alerts = await checkPriceDrops(userId, async (product) => {
    if (product.source === 'shopify_d2c') return shopify.getProduct(product.productUrl);
    // Other sources have no authoritative re-check endpoint configured.
    return null;
  });

  return Response.json({
    alerts: alerts.map((a) => ({
      productId: a.entry.product.id,
      title: a.entry.product.title,
      oldPrice: a.entry.priceWhenAdded,
      newPrice: a.newPrice,
      drop: a.drop,
    })),
    checked: (await listWishlist(userId)).length,
  });
}
