import { bestOfferFor, evaluateOffer, nonPricedOffers } from './offers/eligibility';
import type { Offer, UserOfferState } from './offers/types';
import { trustScore } from './rank/trust';
import type { BuyingOption, ComparisonResult, Product } from './types';
import { formatINR } from './util';

// ---------------------------------------------------------------------------
// "Where should I actually buy this?"
//
// Deduplication gives us the same item across several merchants. This module
// turns that into a decision: price, delivery, returns, trust, Vibe Match and
// the effective price after any verified promotion — then names a winner and
// says why.
//
// Nothing here is invented. Delivery and return columns render as "Not
// published" when the merchant did not tell us, which is often. A comparison
// full of confident-looking guesses would be worse than no comparison at all.
// ---------------------------------------------------------------------------

export function buildBuyingOptions(
  product: Product,
  offers: Offer[],
  user: UserOfferState,
): BuyingOption[] {
  const variants: Product[] = [product, ...(product.alsoAvailableAtProducts ?? [])];

  const options = variants.map((variant) => {
    const ctx = {
      user,
      price: variant.price,
      source: variant.source,
      brand: variant.brand,
      category: variant.category ?? variant.slot,
      productId: variant.id,
    };

    const best = bestOfferFor(offers, variant.price, ctx);
    const others = nonPricedOffers(offers, ctx);
    // An offer that applies but whose value we cannot compute (free shipping,
    // an uncapped bank offer) means the "effective price" is not confirmed.
    const unpriced = offers.some((o) => {
      const e = evaluateOffer(o, ctx);
      return e.eligible && e.effectiveDiscount === undefined;
    });

    const option: BuyingOption = {
      productId: variant.id,
      sourceId: variant.source,
      sourceLabel: variant.sourceLabel,
      productUrl: variant.productUrl,
      affiliateUrl: variant.affiliateUrl,
      price: variant.price,
      mrp: variant.mrp,
      currency: variant.currency,
      deliveryEstimate: variant.deliveryEstimate,
      returnPolicy: variant.returnPolicy,
      availability: variant.availability,
      trust: variant.trust ?? trustScore(variant),
      matchScore: variant.match?.score ?? product.match?.score ?? 0,
      bestOffer: best ?? undefined,
      otherOffers: others.length ? others : undefined,
      effectivePrice: best ? best.effectivePrice : variant.price,
      effectivePriceConfirmed: best ? true : !unpriced,
      dataOrigin: variant.dataOrigin,
      lastCheckedAt: variant.lastCheckedAt,
    };
    return option;
  });

  return markBest(options);
}

/**
 * Picks the option Vibe recommends buying from.
 *
 * Price matters most, but not blindly: a marginally cheaper listing from a
 * low-trust source with unknown stock is not a better buy. Out-of-stock options
 * are never recommended.
 */
export function markBest(options: BuyingOption[]): BuyingOption[] {
  if (options.length <= 1) {
    return options.map((o) => ({ ...o, isBest: options.length === 1 ? undefined : o.isBest }));
  }

  const buyable = options.filter((o) => o.availability !== 'out_of_stock');
  const pool = buyable.length ? buyable : options;

  const cheapest = Math.min(...pool.map((o) => o.effectivePrice));
  const scored = pool.map((o) => {
    // Percentage premium over the cheapest option.
    const premium = cheapest > 0 ? (o.effectivePrice - cheapest) / cheapest : 0;
    let score = 100 - premium * 140;
    if (o.trust.score !== null) score += (o.trust.score - 5) * 3;
    if (o.availability === 'in_stock') score += 8;
    if (o.dataOrigin === 'merchant_api') score += 5; // authoritative price
    if (o.deliveryEstimate) score += 2;
    if (o.returnPolicy) score += 2;
    return { option: o, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const winner = scored[0].option;

  return options.map((o) => {
    if (o.productId !== winner.productId) return { ...o, isBest: false };
    return { ...o, isBest: true, bestReason: explainBest(winner, options, cheapest) };
  });
}

function explainBest(winner: BuyingOption, all: BuyingOption[], cheapest: number): string {
  const parts: string[] = [];
  const others = all.filter((o) => o.productId !== winner.productId);
  const cheapestElsewhere = others.length ? Math.min(...others.map((o) => o.effectivePrice)) : undefined;

  if (winner.bestOffer && winner.effectivePrice < winner.price) {
    parts.push(
      `listed at ${formatINR(winner.price)}, but the verified ${winner.bestOffer.offer.code ?? winner.bestOffer.offer.title} promotion brings it to ${formatINR(winner.effectivePrice)}`,
    );
  } else if (cheapestElsewhere !== undefined && winner.effectivePrice < cheapestElsewhere) {
    parts.push(`cheapest at ${formatINR(winner.effectivePrice)}, saving ${formatINR(cheapestElsewhere - winner.effectivePrice)}`);
  } else if (winner.effectivePrice > cheapest) {
    parts.push(
      `${formatINR(winner.effectivePrice - cheapest)} more than the cheapest listing, but more reliable on stock and returns`,
    );
  } else {
    parts.push(`best price at ${formatINR(winner.effectivePrice)}`);
  }

  if (winner.availability === 'in_stock') parts.push('stock confirmed by the merchant');
  if (winner.trust.score !== null && winner.trust.score >= 8) parts.push(`Vibe Trust ${winner.trust.score.toFixed(1)}/10`);
  if (winner.returnPolicy) parts.push(`returns: ${winner.returnPolicy.toLowerCase()}`);

  const sentence = parts.join(', ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.';
}

/** Total saving available versus the most expensive place to buy. */
export function savingsSummary(options: BuyingOption[]): string | null {
  if (options.length < 2) return null;
  const prices = options.map((o) => o.effectivePrice);
  const spread = Math.max(...prices) - Math.min(...prices);
  if (spread < 50) return null;
  return `${formatINR(spread)} difference between the cheapest and most expensive option`;
}

// --- Multi-product comparison ------------------------------------------------

const NOT_PUBLISHED = null;

/**
 * Side-by-side comparison of DIFFERENT products (as opposed to the same product
 * at different merchants). Picks a Vibe Pick on match score first, then
 * effective price — never on sponsorship.
 */
export function compareProducts(products: Product[]): ComparisonResult {
  if (!products.length) return { products, rows: [], winnerId: null, winnerReason: null };

  const effective = products.map((p) => {
    const best = p.buyingOptions?.find((o) => o.isBest) ?? p.buyingOptions?.[0];
    return best?.effectivePrice ?? p.price;
  });
  const discounts = products.map((p, i) => p.price - effective[i]);

  const rows: ComparisonResult['rows'] = [
    { label: 'Brand', values: products.map((p) => p.brand ?? p.sourceLabel) },
    { label: 'Best merchant', values: products.map((p) => p.buyingOptions?.find((o) => o.isBest)?.sourceLabel ?? p.sourceLabel) },
    { label: 'Listed price', values: products.map((p) => formatINR(p.price)) },
    {
      label: 'Offer',
      values: products.map((p, i) => {
        const best = p.buyingOptions?.find((o) => o.isBest) ?? p.buyingOptions?.[0];
        if (!best?.bestOffer || discounts[i] <= 0) return '—';
        return `${formatINR(discounts[i])} OFF${best.bestOffer.offer.code ? ` (${best.bestOffer.offer.code})` : ''}`;
      }),
    },
    {
      label: 'Effective price',
      values: effective.map((v) => formatINR(v)),
      highlight: effective.indexOf(Math.min(...effective)),
    },
    {
      label: 'Vibe Match',
      values: products.map((p) => (p.match ? `${p.match.score}%` : NOT_PUBLISHED)),
      highlight: products.reduce((bi, p, i, arr) => ((p.match?.score ?? 0) > (arr[bi].match?.score ?? 0) ? i : bi), 0),
    },
    {
      label: 'Vibe Trust',
      values: products.map((p) => (p.trust?.score != null ? `${p.trust.score.toFixed(1)}/10` : 'Not enough data')),
    },
    {
      label: 'Delivery',
      values: products.map((p) => p.deliveryEstimate ?? 'Not published'),
    },
    {
      label: 'Returns',
      values: products.map((p) => p.returnPolicy ?? 'Not published'),
    },
    {
      label: 'Availability',
      values: products.map((p) =>
        p.availability === 'in_stock' ? 'In stock' : p.availability === 'out_of_stock' ? 'Out of stock' : 'May have changed',
      ),
    },
    {
      label: 'Sizes in stock',
      values: products.map((p) => (p.sizesInStock?.length ? p.sizesInStock.join(', ') : p.sizes?.length ? 'Not published per size' : 'Not published')),
    },
  ];

  // Winner: highest Vibe Match, with effective price breaking ties within 4 points.
  let winnerIndex = 0;
  products.forEach((p, i) => {
    const currentBest = products[winnerIndex];
    const diff = (p.match?.score ?? 0) - (currentBest.match?.score ?? 0);
    if (diff > 4) winnerIndex = i;
    else if (Math.abs(diff) <= 4 && effective[i] < effective[winnerIndex]) winnerIndex = i;
  });

  const winner = products[winnerIndex];
  const isCheapest = effective[winnerIndex] === Math.min(...effective);
  const hasOffer = discounts[winnerIndex] > 0;

  const reasonParts = [`highest Vibe Match at ${winner.match?.score ?? 0}%`];
  if (isCheapest) reasonParts.push(`and the lowest effective price at ${formatINR(effective[winnerIndex])}`);
  else reasonParts.push(`at ${formatINR(effective[winnerIndex])}`);
  if (hasOffer) reasonParts.push(`after a verified ${formatINR(discounts[winnerIndex])} promotion`);
  if (winner.availability === 'in_stock') reasonParts.push('with stock confirmed by the merchant');

  return {
    products,
    rows,
    winnerId: winner.id,
    winnerReason: reasonParts.join(', ') + '.',
  };
}
