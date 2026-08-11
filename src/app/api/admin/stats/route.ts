import { listEvents, listOffers, listSearches } from '@/lib/store';
import type { CampaignMetrics } from '@/lib/offers/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function topN(counts: Map<string, number>, n = 8) {
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([label, count]) => ({ label, count }));
}

/**
 * GET /api/admin/stats — internal dashboard metrics.
 * Everything here is computed from recorded events; there are no placeholder
 * numbers. Empty sections mean "no data yet", and the UI says so.
 */
export async function GET() {
  const [searches, events, offers] = await Promise.all([
    listSearches(undefined, 500),
    listEvents(5000),
    listOffers(true),
  ]);

  const byCategory = new Map<string, number>();
  const byOccasion = new Map<string, number>();
  const byBudget = new Map<string, number>();
  const byIntent = new Map<string, number>();
  const sourceStats = new Map<string, { ok: number; total: number; products: number; latency: number[] }>();
  let latencyTotal = 0;

  for (const s of searches) {
    byCategory.set(s.intent.domain, (byCategory.get(s.intent.domain) ?? 0) + 1);
    if (s.intent.occasion) byOccasion.set(s.intent.occasion, (byOccasion.get(s.intent.occasion) ?? 0) + 1);
    const budget = s.intent.budgetPerOutfit ?? s.intent.budgetPerItem ?? s.intent.budgetTotal;
    if (budget) {
      const bucket = budget <= 1000 ? '≤ ₹1,000' : budget <= 3000 ? '₹1–3k' : budget <= 5000 ? '₹3–5k' : budget <= 10000 ? '₹5–10k' : '₹10k+';
      byBudget.set(bucket, (byBudget.get(bucket) ?? 0) + 1);
    }
    byIntent.set(s.query.slice(0, 60), (byIntent.get(s.query.slice(0, 60)) ?? 0) + 1);
    latencyTotal += s.latencyMs;

    for (const outcome of s.sources) {
      const entry = sourceStats.get(outcome.sourceLabel) ?? { ok: 0, total: 0, products: 0, latency: [] };
      entry.total += 1;
      if (outcome.status === 'ok') entry.ok += 1;
      entry.products += outcome.productCount;
      entry.latency.push(outcome.latencyMs);
      sourceStats.set(outcome.sourceLabel, entry);
    }
  }

  const clicks = events.filter((e) => e.type === 'product_clicked');
  const views = events.filter((e) => e.type === 'product_viewed');
  const wishlisted = events.filter((e) => e.type === 'wishlist_added');
  const refinements = events.filter((e) => e.type === 'search_refined');

  const brandClicks = new Map<string, number>();
  let sponsoredClicks = 0;
  let organicClicks = 0;
  for (const c of clicks) {
    const brand = typeof c.payload.brand === 'string' ? c.payload.brand : 'Unknown';
    brandClicks.set(brand, (brandClicks.get(brand) ?? 0) + 1);
    if (c.payload.listing === 'SPONSORED') sponsoredClicks += 1;
    else organicClicks += 1;
  }

  // --- Campaign funnel -----------------------------------------------------
  // Impressions, copies and merchant clicks are directly observed. Redemption
  // is only counted when a caller confirmed it, so `redemptions` stays null
  // rather than showing an invented figure.
  const campaigns: CampaignMetrics[] = offers.map((offer) => {
    const forOffer = events.filter((e) => e.payload.offerId === offer.id);
    const impressions = forOffer.filter((e) => e.type === 'offer_impression').length;
    const codeCopies = forOffer.filter((e) => e.type === 'offer_code_copied').length;
    const merchantClicks = forOffer.filter((e) => e.type === 'offer_merchant_click').length;
    const redemptionEvents = forOffer.filter((e) => e.type === 'offer_redeemed').length;
    return {
      campaign: offer.campaign ?? offer.title,
      code: offer.code,
      impressions,
      codeCopies,
      merchantClicks,
      redemptions: redemptionEvents > 0 ? redemptionEvents : null,
      conversionRate: impressions > 0 ? merchantClicks / impressions : null,
    };
  });

  return Response.json({
    campaigns,
    offerFunnel: {
      impressions: events.filter((e) => e.type === 'offer_impression').length,
      codeCopies: events.filter((e) => e.type === 'offer_code_copied').length,
      merchantClicks: events.filter((e) => e.type === 'offer_merchant_click').length,
      comparisons: events.filter((e) => e.type === 'compare_opened').length,
    },
    searchVolume: searches.length,
    avgLatencyMs: searches.length ? Math.round(latencyTotal / searches.length) : null,
    searchesByCategory: topN(byCategory),
    topOccasions: topN(byOccasion),
    topIntents: topN(byIntent, 10),
    budgets: topN(byBudget),
    sources: [...sourceStats.entries()].map(([label, s]) => ({
      label,
      successRate: s.total ? s.ok / s.total : null,
      avgProducts: s.total ? Math.round(s.products / s.total) : 0,
      avgLatencyMs: s.latency.length ? Math.round(s.latency.reduce((a, b) => a + b, 0) / s.latency.length) : null,
      samples: s.total,
    })),
    engagement: {
      productViews: views.length,
      productClicks: clicks.length,
      clickThroughRate: views.length ? clicks.length / views.length : null,
      wishlistRate: views.length ? wishlisted.length / views.length : null,
      refinements: refinements.length,
      refinementsPerSearch: searches.length ? refinements.length / searches.length : null,
    },
    topBrandsClicked: topN(brandClicks),
    sponsoredVsOrganic: { sponsoredClicks, organicClicks },
  });
}
