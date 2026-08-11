'use client';

import type { ComparisonResult, PipelineEvent, Product, ShoppingIntent, UserProfile, WishlistEntry } from '../types';
import type { Offer } from '../offers/types';

// ---------------------------------------------------------------------------
// Browser-side API helpers. No secrets ever reach this file — every upstream
// call is made server-side by the API routes.
// ---------------------------------------------------------------------------

const USER_KEY = 'vibe.userId';

/** Anonymous, device-local id. Not tied to any personal information. */
export function getUserId(): string {
  if (typeof window === 'undefined') return 'anon';
  try {
    let id = window.localStorage.getItem(USER_KEY);
    if (!id) {
      id = `anon-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      window.localStorage.setItem(USER_KEY, id);
    }
    return id;
  } catch {
    return 'anon';
  }
}

/** Streams NDJSON pipeline events from /api/search. */
export async function streamSearch(
  body: { query: string; organicOnly?: boolean; onlySources?: string[] },
  onEvent: (event: PipelineEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch('/api/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, userId: getUserId() }),
    signal,
  });

  if (!res.ok || !res.body) {
    const message = await res.text().catch(() => '');
    throw new Error(message || `Search failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        onEvent(JSON.parse(line) as PipelineEvent);
      } catch {
        /* ignore partial frames */
      }
    }
  }
  if (buffer.trim()) {
    try {
      onEvent(JSON.parse(buffer) as PipelineEvent);
    } catch {
      /* ignore */
    }
  }
}

export async function postRefine(body: Record<string, unknown>) {
  const res = await fetch('/api/refine', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, userId: getUserId() }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Refine failed');
  return res.json();
}

export async function fetchProfile(): Promise<UserProfile | null> {
  const res = await fetch(`/api/profile?userId=${encodeURIComponent(getUserId())}`);
  if (!res.ok) return null;
  return (await res.json()).profile ?? null;
}

export async function saveProfile(profile: Record<string, unknown>): Promise<UserProfile | null> {
  const res = await fetch('/api/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...profile, userId: getUserId() }),
  });
  if (!res.ok) return null;
  return (await res.json()).profile ?? null;
}

export async function fetchWishlist(): Promise<WishlistEntry[]> {
  const res = await fetch(`/api/wishlist?userId=${encodeURIComponent(getUserId())}`);
  if (!res.ok) return [];
  return (await res.json()).entries ?? [];
}

export async function addWishlist(product: Product, notifyOnPriceDrop = false) {
  await fetch('/api/wishlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ product, notifyOnPriceDrop, userId: getUserId() }),
  });
}

export async function removeWishlist(productId: string) {
  await fetch(`/api/wishlist?userId=${encodeURIComponent(getUserId())}&productId=${encodeURIComponent(productId)}`, {
    method: 'DELETE',
  });
}

export async function refreshWishlistPrices() {
  const res = await fetch('/api/wishlist', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: getUserId() }),
  });
  if (!res.ok) return { alerts: [], checked: 0 };
  return res.json();
}

export function trackEvent(type: string, payload: Record<string, unknown> = {}, searchId?: string) {
  // Fire-and-forget; never blocks the interaction.
  void fetch('/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, payload, searchId }),
    keepalive: true,
  }).catch(() => undefined);
}

/** Campaign funnel events: impression, code copy, merchant click. */
export function trackOffer(type: string, offerId: string, source?: string) {
  void fetch('/api/offers/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, offerId, source, userId: getUserId() }),
    keepalive: true,
  }).catch(() => undefined);
}

export type DecoratedOfferPayload = Offer & { providerLabel?: string; expiryLabel?: string | null; urgent?: boolean };

export async function fetchOffers(slot = 'homepage'): Promise<{
  featured: DecoratedOfferPayload | null;
  available: DecoratedOfferPayload[];
  user: { isNewUser: boolean; firstOrderOfferRedeemed: boolean };
}> {
  const res = await fetch(`/api/offers?slot=${encodeURIComponent(slot)}&userId=${encodeURIComponent(getUserId())}`);
  if (!res.ok) return { featured: null, available: [], user: { isNewUser: true, firstOrderOfferRedeemed: false } };
  return res.json();
}

/** Re-picks the most relevant offer once we know the shopper's intent. */
export async function fetchContextualOffer(intent: ShoppingIntent, slot = 'results'): Promise<DecoratedOfferPayload | null> {
  const res = await fetch('/api/offers', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ intent, slot, userId: getUserId() }),
  });
  if (!res.ok) return null;
  return (await res.json()).featured ?? null;
}

export async function postCompare(products: Product[]): Promise<ComparisonResult> {
  const res = await fetch('/api/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ products, userId: getUserId() }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Comparison failed');
  return res.json();
}

export function formatINR(n: number): string {
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

/** Best price the shopper can actually reach, after verified offers. */
export function effectivePriceOf(product: Product): { price: number; saving: number; sourceLabel: string } {
  const best = product.buyingOptions?.find((o) => o.isBest) ?? product.buyingOptions?.[0];
  if (!best) return { price: product.price, saving: 0, sourceLabel: product.sourceLabel };
  return {
    price: best.effectivePrice,
    saving: Math.max(0, product.price - best.effectivePrice),
    sourceLabel: best.sourceLabel,
  };
}

export function timeAgo(iso: string): string {
  const diff = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diff) || diff < 0) return 'just now';
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${Math.floor(hours / 24)} d ago`;
}
