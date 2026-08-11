import { promises as fs } from 'node:fs';
import path from 'node:path';
import type {
  AnalyticsEvent,
  PriceSnapshot,
  Product,
  SearchHistoryEntry,
  UserProfile,
  WishlistEntry,
} from '../types';
import type { Offer, UserOfferState } from '../offers/types';
import { defaultOffers } from '../offers/catalog';
import { nowIso, slugId } from '../util';

// ---------------------------------------------------------------------------
// Persistence.
//
// Ships with a JSON-file store so the app runs with zero infrastructure.
// The interface is intentionally the shape a Prisma client would expose, so
// swapping to PostgreSQL is a matter of reimplementing this module — no call
// site changes. The schema is mirrored in prisma/schema.prisma.
// ---------------------------------------------------------------------------

const DATA_DIR = path.join(process.cwd(), '.data');

/** Per-user promotional state — drives first-order eligibility. */
type OfferState = {
  userId: string;
  firstOrderOfferRedeemed: boolean;
  firstOrderOfferRedeemedAt?: string;
  redemptions: Record<string, number>;
  firstSeenAt: string;
};

type Collections = {
  profiles: UserProfile[];
  wishlist: WishlistEntry[];
  searches: SearchHistoryEntry[];
  snapshots: PriceSnapshot[];
  events: AnalyticsEvent[];
  offers: Offer[];
  offerStates: OfferState[];
};

const DEFAULTS: Collections = { profiles: [], wishlist: [], searches: [], snapshots: [], events: [], offers: [], offerStates: [] };

const memory: Collections = { profiles: [], wishlist: [], searches: [], snapshots: [], events: [], offers: [], offerStates: [] };
let loaded = false;
let writeQueue: Promise<void> = Promise.resolve();

async function ensureDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    await ensureDir();
    const slots = memory as Record<keyof Collections, unknown[]>;
    for (const key of Object.keys(DEFAULTS) as (keyof Collections)[]) {
      try {
        const raw = await fs.readFile(path.join(DATA_DIR, `${key}.json`), 'utf8');
        const parsed: unknown = JSON.parse(raw);
        slots[key] = Array.isArray(parsed) ? parsed : [];
      } catch {
        slots[key] = [];
      }
    }
  } catch {
    /* read-only filesystem — stay in memory */
  }
  // Seed Vibe's own campaigns on first run so the promotion system is live
  // out of the box. Admin edits persist and are never overwritten.
  if (!memory.offers.length) {
    memory.offers = defaultOffers();
    persist('offers');
  }
}

function persist(key: keyof Collections) {
  writeQueue = writeQueue
    .then(async () => {
      await ensureDir();
      await fs.writeFile(path.join(DATA_DIR, `${key}.json`), JSON.stringify(memory[key], null, 2), 'utf8');
    })
    .catch(() => {
      /* never let persistence break a request */
    });
}

const MAX_EVENTS = 5000;
const MAX_SEARCHES = 500;
const MAX_SNAPSHOTS = 20000;

// --- Profile ---------------------------------------------------------------

export async function getProfile(userId: string): Promise<UserProfile | null> {
  await load();
  return memory.profiles.find((p) => p.userId === userId) ?? null;
}

export async function saveProfile(profile: Omit<UserProfile, 'updatedAt'>): Promise<UserProfile> {
  await load();
  const next: UserProfile = { ...profile, updatedAt: nowIso() };
  const i = memory.profiles.findIndex((p) => p.userId === profile.userId);
  if (i >= 0) memory.profiles[i] = next;
  else memory.profiles.push(next);
  persist('profiles');
  return next;
}

// --- Wishlist ---------------------------------------------------------------

export async function listWishlist(userId: string): Promise<WishlistEntry[]> {
  await load();
  return memory.wishlist.filter((w) => w.userId === userId).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export async function addToWishlist(userId: string, product: Product, notifyOnPriceDrop = false): Promise<WishlistEntry> {
  await load();
  const existing = memory.wishlist.find((w) => w.userId === userId && w.product.id === product.id);
  if (existing) {
    existing.notifyOnPriceDrop = notifyOnPriceDrop || existing.notifyOnPriceDrop;
    persist('wishlist');
    return existing;
  }
  const entry: WishlistEntry = {
    id: slugId('wl', userId, product.id),
    userId,
    product,
    addedAt: nowIso(),
    notifyOnPriceDrop,
    priceWhenAdded: product.price,
  };
  memory.wishlist.push(entry);
  persist('wishlist');
  await recordSnapshot(product);
  return entry;
}

export async function removeFromWishlist(userId: string, productId: string): Promise<void> {
  await load();
  const i = memory.wishlist.findIndex((w) => w.userId === userId && w.product.id === productId);
  if (i >= 0) {
    memory.wishlist.splice(i, 1);
    persist('wishlist');
  }
}

// --- Price history ----------------------------------------------------------

export function snapshotKey(product: Product): string {
  return `${product.source}:${product.sourceProductId ?? product.productUrl}`;
}

export async function recordSnapshot(product: Product): Promise<void> {
  await load();
  const key = snapshotKey(product);
  const last = [...memory.snapshots].reverse().find((s) => s.productKey === key);
  // Only store a point when something actually changed — keeps history honest.
  if (last && last.price === product.price && last.availability === (product.availability ?? 'unknown')) return;
  memory.snapshots.push({
    productKey: key,
    price: product.price,
    currency: product.currency,
    availability: product.availability ?? 'unknown',
    checkedAt: product.lastCheckedAt,
    source: product.source,
  });
  if (memory.snapshots.length > MAX_SNAPSHOTS) memory.snapshots.splice(0, memory.snapshots.length - MAX_SNAPSHOTS);
  persist('snapshots');
}

export async function priceHistory(product: Product): Promise<PriceSnapshot[]> {
  await load();
  const key = snapshotKey(product);
  return memory.snapshots.filter((s) => s.productKey === key).sort((a, b) => a.checkedAt.localeCompare(b.checkedAt));
}

/** Only ever returns an insight when real history exists. */
export async function priceInsight(product: Product): Promise<string | null> {
  const history = await priceHistory(product);
  if (history.length < 2) return null;
  const earliest = history[0];
  const diff = earliest.price - product.price;
  if (Math.abs(diff) < 25) return null;
  const days = Math.max(1, Math.round((Date.parse(product.lastCheckedAt) - Date.parse(earliest.checkedAt)) / 86400000));
  return diff > 0
    ? `₹${diff.toLocaleString('en-IN')} cheaper than ${days} day${days > 1 ? 's' : ''} ago`
    : `₹${Math.abs(diff).toLocaleString('en-IN')} more than ${days} day${days > 1 ? 's' : ''} ago`;
}

/** Wishlist price-drop check. Uses the source's own availability/price lookup. */
export async function checkPriceDrops(
  userId: string,
  refresh: (product: Product) => Promise<Product | null>,
): Promise<{ entry: WishlistEntry; newPrice: number; drop: number }[]> {
  const entries = (await listWishlist(userId)).filter((e) => e.notifyOnPriceDrop);
  const alerts: { entry: WishlistEntry; newPrice: number; drop: number }[] = [];
  for (const entry of entries) {
    const fresh = await refresh(entry.product).catch(() => null);
    if (!fresh) continue;
    await recordSnapshot(fresh);
    if (fresh.price < entry.product.price) {
      alerts.push({ entry, newPrice: fresh.price, drop: entry.product.price - fresh.price });
    }
    entry.product = fresh;
  }
  if (alerts.length) persist('wishlist');
  return alerts;
}

// --- Search history ----------------------------------------------------------

export async function recordSearch(entry: SearchHistoryEntry): Promise<void> {
  await load();
  memory.searches.push(entry);
  if (memory.searches.length > MAX_SEARCHES) memory.searches.splice(0, memory.searches.length - MAX_SEARCHES);
  persist('searches');
}

export async function listSearches(userId?: string, limit = 25): Promise<SearchHistoryEntry[]> {
  await load();
  return memory.searches
    .filter((s) => !userId || s.userId === userId)
    .slice(-limit)
    .reverse();
}

// --- Analytics ----------------------------------------------------------------

export async function recordEvent(event: AnalyticsEvent): Promise<void> {
  await load();
  memory.events.push(event);
  if (memory.events.length > MAX_EVENTS) memory.events.splice(0, memory.events.length - MAX_EVENTS);
  persist('events');
}

export async function listEvents(limit = 2000): Promise<AnalyticsEvent[]> {
  await load();
  return memory.events.slice(-limit);
}

// --- Offers -------------------------------------------------------------------

export async function listOffers(includeInactive = false): Promise<Offer[]> {
  await load();
  return memory.offers.filter((o) => includeInactive || o.isActive);
}

export async function getOffer(id: string): Promise<Offer | null> {
  await load();
  return memory.offers.find((o) => o.id === id) ?? null;
}

export async function upsertOffer(offer: Offer): Promise<Offer> {
  await load();
  const next: Offer = { ...offer, updatedAt: nowIso(), createdAt: offer.createdAt ?? nowIso() };
  const i = memory.offers.findIndex((o) => o.id === offer.id);
  if (i >= 0) memory.offers[i] = next;
  else memory.offers.push(next);
  persist('offers');
  return next;
}

export async function deleteOffer(id: string): Promise<void> {
  await load();
  const i = memory.offers.findIndex((o) => o.id === id);
  if (i >= 0) {
    memory.offers.splice(i, 1);
    persist('offers');
  }
}

/**
 * Per-user promotional state.
 *
 * "New user" is derived from real behaviour — no recorded searches and no
 * redemptions — rather than a flag we set optimistically.
 */
export async function getOfferState(userId: string): Promise<UserOfferState> {
  await load();
  let state = memory.offerStates.find((s) => s.userId === userId);
  if (!state) {
    state = { userId, firstOrderOfferRedeemed: false, redemptions: {}, firstSeenAt: nowIso() };
    memory.offerStates.push(state);
    persist('offerStates');
  }
  const priorSearches = memory.searches.filter((s) => s.userId === userId).length;
  return {
    userId,
    isNewUser: !state.firstOrderOfferRedeemed && priorSearches <= 1,
    firstOrderOfferRedeemed: state.firstOrderOfferRedeemed,
    firstOrderOfferRedeemedAt: state.firstOrderOfferRedeemedAt,
    redemptions: { ...state.redemptions },
  };
}

export async function recordRedemption(userId: string, offerId: string, isFirstOrder: boolean): Promise<void> {
  await load();
  let state = memory.offerStates.find((s) => s.userId === userId);
  if (!state) {
    state = { userId, firstOrderOfferRedeemed: false, redemptions: {}, firstSeenAt: nowIso() };
    memory.offerStates.push(state);
  }
  state.redemptions[offerId] = (state.redemptions[offerId] ?? 0) + 1;
  if (isFirstOrder) {
    state.firstOrderOfferRedeemed = true;
    state.firstOrderOfferRedeemedAt = nowIso();
  }
  persist('offerStates');
}

/** Test helper. */
export function __reset() {
  Object.assign(memory, { profiles: [], wishlist: [], searches: [], snapshots: [], events: [], offers: defaultOffers(), offerStates: [] });
  loaded = true;
}
