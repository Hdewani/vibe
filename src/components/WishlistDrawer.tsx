'use client';

import { useState } from 'react';
import { effectivePriceOf, formatINR, refreshWishlistPrices, trackOffer } from '@/lib/client/api';
import type { Product, WishlistEntry } from '@/lib/types';
import { AvailabilityNote, ProductImage } from './atoms';
import { CouponCode } from './offers';

type Entry = WishlistEntry & { history?: unknown[] };

export function WishlistDrawer({
  open,
  entries,
  onClose,
  onRemove,
  onOpenProduct,
  onReload,
}: {
  open: boolean;
  entries: Entry[];
  onClose: () => void;
  onRemove: (productId: string) => void;
  onOpenProduct: (p: Product) => void;
  onReload: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  if (!open) return null;

  const check = async () => {
    setChecking(true);
    setResult(null);
    const res = await refreshWishlistPrices();
    setChecking(false);
    const alerts = (res.alerts ?? []) as { title: string; drop: number }[];
    setResult(
      alerts.length
        ? `${alerts.length} price drop${alerts.length > 1 ? 's' : ''}: ${alerts.map((a) => `${a.title} (−${formatINR(a.drop)})`).join(', ')}`
        : 'No price drops since the last check. Only sources that publish live prices can be re-checked.',
    );
    onReload();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-md flex-col bg-paper shadow-modal"
        onClick={(e) => e.stopPropagation()}
        aria-label="Wishlist"
      >
        <header className="flex items-center justify-between border-b border-paper-line px-5 py-4">
          <div>
            <h2 className="font-display text-[22px] text-ink">Saved items</h2>
            <p className="text-[12.5px] text-ink-mute">{entries.length} item{entries.length === 1 ? '' : 's'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close wishlist" className="grid h-9 w-9 place-items-center rounded-full text-ink-mute hover:bg-paper-sink hover:text-ink">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className="flex-1 overflow-y-auto">
          {entries.length === 0 ? (
            <p className="px-5 py-10 text-center text-[14px] text-ink-mute">
              Nothing saved yet. Tap the heart on any product to keep an eye on it.
            </p>
          ) : (
            <ul className="divide-y divide-paper-line">
              {entries.map((entry) => {
                const drop = entry.priceWhenAdded - entry.product.price;
                const { price: effective, saving, sourceLabel } = effectivePriceOf(entry.product);
                const offer = entry.product.buyingOptions?.find((o) => o.isBest)?.bestOffer ?? entry.product.appliedOffers?.[0];
                return (
                  <li key={entry.id} className="flex gap-3 p-4">
                    <button type="button" onClick={() => onOpenProduct(entry.product)} className="shrink-0 overflow-hidden rounded-xl bg-paper-sink">
                      <ProductImage product={entry.product} className="h-24 w-20" />
                    </button>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="vibe-label truncate">{entry.product.brand ?? entry.product.sourceLabel}</p>
                      <button type="button" onClick={() => onOpenProduct(entry.product)} className="block text-left">
                        <p className="line-clamp-2 text-[13.5px] leading-snug text-ink hover:underline">{entry.product.title}</p>
                      </button>
                      <p className="text-[13px] font-semibold tabular-nums text-ink">{formatINR(entry.product.price)}</p>
                      {Math.abs(drop) >= 25 ? (
                        <p className={`text-[12px] font-medium ${drop > 0 ? 'text-accent-deep' : 'text-ink-mute'}`}>
                          {drop > 0 ? `${formatINR(drop)} cheaper since you saved it` : `${formatINR(-drop)} more since you saved it`}
                        </p>
                      ) : null}
                      <AvailabilityNote product={entry.product} />

                      {saving > 0 && offer ? (
                        <div className="mt-1.5 rounded-lg border border-gold-line bg-gold-soft/70 px-2.5 py-2">
                          <p className="text-[12px] leading-snug text-ink">
                            🎉 You can save <span className="font-semibold">{formatINR(saving)}</span> —{' '}
                            <span className="font-semibold tabular-nums">{formatINR(effective)}</span> effective at {sourceLabel}
                          </p>
                          <div className="mt-1.5">
                            <CouponCode offer={offer.offer} source="wishlist" />
                          </div>
                        </div>
                      ) : null}

                      <div className="flex gap-3 pt-1">
                        <a
                          href={entry.product.affiliateUrl ?? entry.product.productUrl}
                          target="_blank"
                          rel="noopener noreferrer nofollow sponsored"
                          onClick={() => {
                            if (offer) trackOffer('offer_merchant_click', offer.offer.id, 'wishlist');
                          }}
                          className="text-[12.5px] font-medium text-ink underline-offset-2 hover:underline"
                        >
                          {offer ? `Shop with ${offer.offer.code ?? 'offer'}` : `Shop at ${entry.product.sourceLabel}`}
                        </a>
                        <button type="button" onClick={() => onRemove(entry.product.id)} className="text-[12.5px] text-ink-mute hover:text-ink">
                          Remove
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <footer className="space-y-2 border-t border-paper-line p-4">
          <button
            type="button"
            onClick={check}
            disabled={checking || !entries.length}
            className="w-full rounded-pill bg-ink px-4 py-2.5 text-[13.5px] font-medium text-paper transition-colors hover:bg-accent-deep disabled:bg-ink/20"
          >
            {checking ? 'Re-checking live prices…' : 'Check for price drops now'}
          </button>
          {result ? <p className="text-[12.5px] leading-relaxed text-ink-soft">{result}</p> : null}
          <p className="text-[11.5px] leading-relaxed text-ink-faint">
            Price alerts compare real snapshots taken each time Vibe re-checks a product. No history is invented.
          </p>
        </footer>
      </aside>
    </div>
  );
}
