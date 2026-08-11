'use client';

import { useEffect, useState } from 'react';
import { formatINR, postCompare } from '@/lib/client/api';
import type { ComparisonResult, Product } from '@/lib/types';
import { ProductImage } from './atoms';

// ---------------------------------------------------------------------------
// Compare — pick up to four products, see them side by side, get a Vibe Pick.
//
// The winner is decided on match score and effective price. Sponsorship is not
// an input, and the winning row says exactly why it won.
// ---------------------------------------------------------------------------

export function CompareTray({
  products,
  onRemove,
  onClear,
  onOpen,
}: {
  products: Product[];
  onRemove: (id: string) => void;
  onClear: () => void;
  onOpen: () => void;
}) {
  if (!products.length) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 animate-slide-up px-3 pb-3 sm:px-6 sm:pb-5">
      <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-3 rounded-xl2 border border-paper-line bg-paper/95 p-3 shadow-lift backdrop-blur">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <span className="vibe-label pl-1">Compare</span>
          {products.map((p) => (
            <span key={p.id} className="group relative">
              <span className="block h-14 w-12 overflow-hidden rounded-lg border border-paper-line bg-paper-sink">
                <ProductImage product={p} className="h-full w-full" />
              </span>
              <button
                type="button"
                onClick={() => onRemove(p.id)}
                aria-label={`Remove ${p.title} from comparison`}
                className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-paper opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
              </button>
            </span>
          ))}
          {products.length < 4 ? (
            <span className="grid h-14 w-12 place-items-center rounded-lg border border-dashed border-paper-line text-[11px] text-ink-faint">
              +
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={onClear} className="text-[13px] text-ink-mute hover:text-ink">
            Clear
          </button>
          <button type="button" onClick={onOpen} disabled={products.length < 2} className="vibe-btn">
            Compare {products.length}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CompareModal({
  products,
  onClose,
  onOpenProduct,
}: {
  products: Product[];
  onClose: () => void;
  onOpenProduct: (p: Product) => void;
}) {
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    postCompare(products)
      .then((r) => {
        if (!cancelled) setResult(r);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      cancelled = true;
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [products, onClose]);

  const winner = result?.winnerId ? products.find((p) => p.id === result.winnerId) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-sm animate-fade-in sm:items-center sm:p-6" onClick={onClose}>
      <div
        className="max-h-[94vh] w-full max-w-5xl animate-scale-in overflow-y-auto rounded-t-xl2 bg-paper shadow-modal sm:rounded-xl2"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-paper-line bg-paper/95 px-5 py-4 backdrop-blur">
          <div>
            <h2 className="font-display text-[24px] leading-tight text-ink">Compare</h2>
            <p className="text-[12.5px] text-ink-mute">{products.length} products, side by side</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close comparison" className="grid h-9 w-9 place-items-center rounded-full text-ink-mute hover:bg-paper-sink hover:text-ink">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {error ? <p className="p-6 text-[14px] text-ink-soft">{error}</p> : null}

        {!result && !error ? (
          <div className="space-y-3 p-6">
            <div className="vibe-skeleton h-40 w-full rounded-card" />
            <div className="vibe-skeleton h-4 w-1/2 rounded" />
          </div>
        ) : null}

        {result ? (
          <div className="p-5 sm:p-6">
            {winner ? (
              <div className="mb-5 rounded-card border border-accent/25 bg-accent-soft/60 px-4 py-4">
                <p className="vibe-label mb-1 text-accent-deep">🏆 Vibe Pick</p>
                <p className="font-display text-[20px] leading-tight text-ink">{winner.title}</p>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">{result.winnerReason}</p>
              </div>
            ) : null}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse">
                <thead>
                  <tr>
                    <th className="table-cell w-36 text-left" />
                    {products.map((p) => (
                      <th key={p.id} className="table-cell min-w-[150px] text-left align-top">
                        <button type="button" onClick={() => onOpenProduct(p)} className="group block w-full text-left">
                          <span className={`block overflow-hidden rounded-lg border bg-paper-sink ${p.id === result.winnerId ? 'border-accent' : 'border-paper-line'}`}>
                            <ProductImage product={p} className="h-28 w-full" />
                          </span>
                          <span className="mt-2 block line-clamp-2 text-[12.5px] font-medium leading-snug text-ink group-hover:underline">
                            {p.title}
                          </span>
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-paper-line">
                  {result.rows.map((row) => (
                    <tr key={row.label}>
                      <th className="table-cell vibe-label text-left">{row.label}</th>
                      {row.values.map((value, i) => (
                        <td
                          key={`${row.label}-${i}`}
                          className={`table-cell ${row.highlight === i ? 'font-semibold text-accent-deep' : 'text-ink-soft'}`}
                        >
                          {value ?? <span className="text-ink-faint">Not published</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              {products.map((p) => {
                const best = p.buyingOptions?.find((o) => o.isBest) ?? p.buyingOptions?.[0];
                return (
                  <a
                    key={p.id}
                    href={best?.affiliateUrl ?? best?.productUrl ?? p.productUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow sponsored"
                    className={p.id === result.winnerId ? 'vibe-btn' : 'vibe-btn-ghost'}
                  >
                    Buy at {best?.sourceLabel ?? p.sourceLabel} · {formatINR(best?.effectivePrice ?? p.price)}
                  </a>
                );
              })}
            </div>

            <p className="mt-4 text-[11.5px] leading-relaxed text-ink-faint">
              The Vibe Pick is chosen on match quality and effective price. Sponsorship never influences it, and every
              purchase completes on the merchant&rsquo;s own site.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
