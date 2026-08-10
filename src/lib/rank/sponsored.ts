import type { Product } from '../types';

// ---------------------------------------------------------------------------
// Sponsored vs organic.
//
// The rule the product brief demands, enforced structurally:
//   • Sponsorship NEVER changes a product's Vibe Match score or its position
//     within the organic ranking.
//   • Sponsored items are interleaved at fixed, capped slots AFTER the organic
//     ranking is final, and are always labelled.
//   • "Organic only" removes them without disturbing the organic order — a
//     property asserted by the test suite.
//   • The "why we recommend this" explanation is produced by the same
//     deterministic scorer regardless of sponsorship.
// ---------------------------------------------------------------------------

export type SponsoredListing = {
  id: string;
  sponsorId: string;
  sponsorName: string;
  /** Match by exact product id, or by brand + keyword. */
  productId?: string;
  brand?: string;
  keyword?: string;
  activeUntil?: string;
};

/** No sponsors are seeded. Populate via the admin API or the store. */
let listings: SponsoredListing[] = [];

export function setSponsoredListings(next: SponsoredListing[]) {
  listings = next;
}

export function getSponsoredListings(): SponsoredListing[] {
  const now = Date.now();
  return listings.filter((l) => !l.activeUntil || Date.parse(l.activeUntil) > now);
}

/** Tags products that match an active sponsorship. Does not reorder anything. */
export function tagSponsored(products: Product[]): Product[] {
  const active = getSponsoredListings();
  if (!active.length) return products;
  return products.map((p) => {
    const match = active.find((l) => {
      if (l.productId) return l.productId === p.id;
      const brandOk = l.brand ? `${p.brand ?? ''} ${p.sourceLabel}`.toLowerCase().includes(l.brand.toLowerCase()) : true;
      const kwOk = l.keyword ? p.title.toLowerCase().includes(l.keyword.toLowerCase()) : true;
      return brandOk && kwOk && (l.brand || l.keyword);
    });
    if (!match) return p;
    return { ...p, listing: 'SPONSORED' as const, sponsorId: match.sponsorId };
  });
}

export const SPONSORED_SLOT_POSITIONS = [2, 8]; // 0-indexed insert points
const MAX_SPONSORED = 2;

/**
 * Produces the final display order. Organic products keep their relative
 * ranking exactly; sponsored ones are inserted at fixed positions.
 */
export function applySponsoredPlacement(ranked: Product[], organicOnly: boolean): Product[] {
  const organic = ranked.filter((p) => p.listing !== 'SPONSORED');
  if (organicOnly) return organic;

  const sponsored = ranked.filter((p) => p.listing === 'SPONSORED').slice(0, MAX_SPONSORED);
  if (!sponsored.length) return organic;

  const out = [...organic];
  sponsored.forEach((s, i) => {
    const pos = Math.min(SPONSORED_SLOT_POSITIONS[i] ?? out.length, out.length);
    out.splice(pos, 0, s);
  });
  return out;
}

/** Test/dev helper. */
export function __resetSponsored() {
  listings = [];
}
