'use client';

import { formatINR, trackEvent, trackOffer } from '@/lib/client/api';
import type { BuyingOption } from '@/lib/types';
import { CouponCode } from './offers';

// ---------------------------------------------------------------------------
// "Where should you buy?"
//
// The answer to the question a price-comparison table usually dodges. Columns
// render "Not published" wherever the merchant did not give us the fact —
// which is honest, and also tells the shopper something useful about the seller.
// ---------------------------------------------------------------------------

function NotPublished() {
  return <span className="text-ink-faint">Not published</span>;
}

function AvailabilityCell({ option }: { option: BuyingOption }) {
  if (option.availability === 'in_stock') return <span className="text-accent-deep">In stock</span>;
  if (option.availability === 'out_of_stock') return <span className="text-ink-mute">Out of stock</span>;
  return <span className="text-ink-mute" title="This source does not publish live stock data">May have changed</span>;
}

export function BuyingOptions({ options, searchId }: { options: BuyingOption[]; searchId?: string }) {
  if (!options.length) return null;

  const best = options.find((o) => o.isBest);
  const multi = options.length > 1;
  const anyOffer = options.some((o) => o.bestOffer);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-[19px] text-ink">Where should you buy?</h3>
        <span className="text-[12px] text-ink-mute">
          {multi ? `${options.length} places selling this` : 'Available from one merchant'}
        </span>
      </div>

      <div className="overflow-hidden rounded-card border border-paper-line bg-paper">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse">
            <thead>
              <tr className="border-b border-paper-line bg-paper-warm text-left">
                <th className="table-cell vibe-label">Store</th>
                <th className="table-cell vibe-label text-right">Price</th>
                {anyOffer ? <th className="table-cell vibe-label text-right">Offer</th> : null}
                <th className="table-cell vibe-label text-right">You pay</th>
                <th className="table-cell vibe-label">Delivery</th>
                <th className="table-cell vibe-label">Returns</th>
                <th className="table-cell vibe-label text-right">Trust</th>
                <th className="table-cell vibe-label text-right">Vibe</th>
                <th className="table-cell" />
              </tr>
            </thead>
            <tbody className="divide-y divide-paper-line">
              {options.map((o) => (
                <tr key={o.productId} className={o.isBest ? 'bg-accent-soft/40' : undefined}>
                  <td className="table-cell">
                    <span className="flex items-center gap-2 font-medium text-ink">
                      {o.isBest ? <span aria-label="Best option">🏆</span> : null}
                      {o.sourceLabel}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-ink-faint">
                      {o.dataOrigin === 'merchant_api' ? 'Direct from merchant feed' : 'Public listing via search'}
                    </span>
                  </td>

                  <td className="table-cell text-right tabular-nums">
                    <span className={o.effectivePrice < o.price ? 'text-ink-mute line-through' : 'font-semibold text-ink'}>
                      {formatINR(o.price)}
                    </span>
                  </td>

                  {anyOffer ? (
                    <td className="table-cell text-right">
                      {o.bestOffer ? (
                        <span className="font-medium text-gold-deep">
                          −{formatINR(o.price - o.bestOffer.effectivePrice)}
                          {o.bestOffer.offer.code ? (
                            <span className="ml-1 font-mono text-[11px] opacity-75">{o.bestOffer.offer.code}</span>
                          ) : null}
                        </span>
                      ) : o.otherOffers?.length ? (
                        <span className="text-[12px] text-ink-mute">{o.otherOffers[0].title}</span>
                      ) : (
                        <span className="text-ink-faint">—</span>
                      )}
                    </td>
                  ) : null}

                  <td className="table-cell text-right">
                    <span className="font-semibold tabular-nums text-ink">{formatINR(o.effectivePrice)}</span>
                    {!o.effectivePriceConfirmed ? (
                      <span className="ml-1 text-[11px] text-ink-faint" title="An offer applies but its exact value depends on checkout">
                        approx.
                      </span>
                    ) : null}
                  </td>

                  <td className="table-cell">{o.deliveryEstimate ?? <NotPublished />}</td>
                  <td className="table-cell">{o.returnPolicy ?? <NotPublished />}</td>

                  <td className="table-cell text-right tabular-nums">
                    {o.trust.score !== null ? (
                      o.trust.score.toFixed(1)
                    ) : (
                      <span className="text-ink-faint" title="Not enough independent signals">
                        —
                      </span>
                    )}
                  </td>

                  <td className="table-cell text-right tabular-nums font-medium text-ink">{o.matchScore}%</td>

                  <td className="table-cell text-right">
                    <a
                      href={o.affiliateUrl ?? o.productUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow sponsored"
                      onClick={() => {
                        trackEvent('source_clicked', { source: o.sourceId, price: o.effectivePrice }, searchId);
                        if (o.bestOffer) trackOffer('offer_merchant_click', o.bestOffer.offer.id, o.sourceId);
                      }}
                      className={o.isBest ? 'vibe-btn px-4 py-2 text-[13px]' : 'vibe-btn-ghost'}
                    >
                      Buy
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {best?.bestReason ? (
          <div className="border-t border-paper-line bg-paper-warm px-4 py-3.5">
            <p className="vibe-label mb-1">🏆 Best effective price — {best.sourceLabel}</p>
            <p className="text-[13px] leading-relaxed text-ink-soft">{best.bestReason}</p>
            {best.bestOffer ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <CouponCode offer={best.bestOffer.offer} source={best.sourceId} />
                <span className="text-[11.5px] text-ink-faint">
                  Applied at {best.sourceLabel}&rsquo;s checkout — Vibe does not process payments.
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="text-[11.5px] leading-relaxed text-ink-faint">
        Delivery and return columns show only what each merchant published. Blank entries mean the merchant did not
        share that detail, not that the service is unavailable.
      </p>
    </section>
  );
}
