'use client';

import { useEffect, useState } from 'react';
import { effectivePriceOf, formatINR, trackEvent } from '@/lib/client/api';
import type { PriceSnapshot, Product } from '@/lib/types';
import { BuyingOptions } from './BuyingOptions';
import { CouponCode, offerHeadline, ProviderTag } from './offers';
import {
  AvailabilityNote,
  HeartIcon,
  MatchBadge,
  PriceBlock,
  PriceFreshness,
  ProductImage,
  SourceBadge,
  SponsoredTag,
  TrustBadge,
  WhyBlock,
} from './atoms';

export function ProductModal({
  product,
  onClose,
  onWishlist,
  wishlisted,
  history,
  searchId,
}: {
  product: Product | null;
  onClose: () => void;
  onWishlist: (p: Product) => void;
  wishlisted: boolean;
  history?: PriceSnapshot[];
  searchId?: string;
}) {
  const [imageIndex, setImageIndex] = useState(0);

  useEffect(() => {
    setImageIndex(0);
    if (!product) return;
    trackEvent('product_viewed', { source: product.source, brand: product.brand, price: product.price }, searchId);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [product, onClose, searchId]);

  if (!product) return null;

  const merchantUrl = product.affiliateUrl ?? product.productUrl;
  const merchantHost = (() => {
    try {
      return new URL(product.productUrl).host.replace(/^www\./, '');
    } catch {
      return product.sourceLabel;
    }
  })();

  const priceChange = history && history.length > 1 ? history[0].price - product.price : 0;
  const images = product.images.length ? product.images : [];
  const { price: effective, saving, sourceLabel: bestSource } = effectivePriceOf(product);
  const bestOffer = product.buyingOptions?.find((o) => o.isBest)?.bestOffer ?? product.appliedOffers?.[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 backdrop-blur-sm animate-fade-in sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={product.title}
      onClick={onClose}
    >
      <div
        className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-t-[24px] bg-paper shadow-modal sm:rounded-[24px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-paper-line bg-paper/95 px-5 py-3 backdrop-blur">
          <div className="flex items-center gap-2">
            <SourceBadge product={product} />
            {product.listing === 'SPONSORED' ? <SponsoredTag /> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full text-ink-mute transition-colors hover:bg-paper-sink hover:text-ink"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="grid gap-6 p-5 sm:grid-cols-2 sm:gap-8 sm:p-7">
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl bg-paper-sink">
              <ProductImage
                product={{ ...product, images: images.length ? [images[imageIndex]] : [] }}
                className="h-[320px] w-full sm:h-[430px]"
              />
            </div>
            {images.length > 1 ? (
              <div className="no-scrollbar flex gap-2 overflow-x-auto">
                {images.slice(0, 6).map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setImageIndex(i)}
                    className={`h-16 w-14 shrink-0 overflow-hidden rounded-lg border transition-colors ${
                      i === imageIndex ? 'border-ink' : 'border-paper-line hover:border-ink/30'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              {product.brand ? <p className="vibe-label">{product.brand}</p> : null}
              <h2 className="font-display text-[26px] leading-tight text-ink sm:text-[30px]">{product.title}</h2>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {product.match ? <MatchBadge score={product.match.score} size="lg" /> : null}
                <TrustBadge product={product} />
              </div>
            </div>

            <div className="space-y-2">
              <PriceBlock product={product} large />

              {saving > 0 && bestOffer ? (
                <div className="rounded-xl border border-gold-line bg-gold-soft/70 px-3.5 py-3">
                  <ProviderTag offer={bestOffer.offer} />
                  <p className="mt-1 text-[14px] text-ink">
                    <span className="font-semibold">{offerHeadline(bestOffer.offer)}</span> — you pay{' '}
                    <span className="font-semibold tabular-nums">{formatINR(effective)}</span> at {bestSource}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <CouponCode offer={bestOffer.offer} source={product.source} />
                    {bestOffer.offer.minimumOrderValue ? (
                      <span className="text-[11.5px] text-ink-mute">
                        Minimum order {formatINR(bestOffer.offer.minimumOrderValue)}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <AvailabilityNote product={product} />
                <PriceFreshness product={product} />
              </div>
              {history && history.length > 1 && Math.abs(priceChange) >= 25 ? (
                <p className="text-[13px] font-medium text-accent-deep">
                  {priceChange > 0
                    ? `${formatINR(priceChange)} cheaper than when you first saved it`
                    : `${formatINR(Math.abs(priceChange))} more than when you first saved it`}
                </p>
              ) : (
                <p className="text-[12px] text-ink-faint">
                  Price history builds up as Vibe re-checks this product — nothing is shown until there is real history.
                </p>
              )}
            </div>

            {product.match ? <WhyBlock text={product.match.explanation} /> : null}

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              {product.sizes?.length ? (
                <div className="col-span-2">
                  <dt className="vibe-label mb-1.5">Sizes</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {product.sizes.map((size) => {
                      const inStock = !product.sizesInStock || product.sizesInStock.includes(size);
                      return (
                        <span
                          key={size}
                          className={`rounded-lg border px-2.5 py-1 text-[12px] ${
                            inStock ? 'border-paper-line text-ink-soft' : 'border-paper-line/60 text-ink-faint line-through'
                          }`}
                          title={inStock ? 'Reported available' : 'Reported unavailable'}
                        >
                          {size}
                        </span>
                      );
                    })}
                  </dd>
                </div>
              ) : null}

              {product.colors?.length ? (
                <div className="col-span-2">
                  <dt className="vibe-label mb-1.5">Colours</dt>
                  <dd className="text-ink-soft">{product.colors.slice(0, 8).join(', ')}</dd>
                </div>
              ) : null}

              {product.rating !== undefined ? (
                <div>
                  <dt className="vibe-label mb-1">Rating</dt>
                  <dd className="text-ink-soft">
                    {product.rating.toFixed(1)}★{product.reviewCount ? ` · ${product.reviewCount.toLocaleString('en-IN')} reviews` : ''}
                  </dd>
                </div>
              ) : (
                <div>
                  <dt className="vibe-label mb-1">Rating</dt>
                  <dd className="text-ink-faint">Not published by this source</dd>
                </div>
              )}

              <div>
                <dt className="vibe-label mb-1">Source</dt>
                <dd className="text-ink-soft">{merchantHost}</dd>
              </div>
            </dl>

            {product.description ? (
              <div>
                <p className="vibe-label mb-1.5">From the merchant</p>
                <p className="text-[13px] leading-relaxed text-ink-soft">{product.description}</p>
                <p className="mt-1 text-[11px] text-ink-faint">Excerpt from {product.sourceLabel}&rsquo;s own listing.</p>
              </div>
            ) : null}

            <div className="sticky bottom-0 -mx-5 flex gap-2 border-t border-paper-line bg-paper px-5 py-4 sm:static sm:mx-0 sm:border-0 sm:p-0">
              <a
                href={merchantUrl}
                target="_blank"
                rel="noopener noreferrer nofollow sponsored"
                onClick={() =>
                  trackEvent(
                    'product_clicked',
                    { source: product.source, brand: product.brand, price: product.price, listing: product.listing, matchScore: product.match?.score ?? 0 },
                    searchId,
                  )
                }
                className="flex flex-1 items-center justify-center gap-2 rounded-pill bg-ink px-5 py-3 text-[14px] font-medium text-paper transition-colors hover:bg-accent-deep"
              >
                Shop at {product.sourceLabel}
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M7 17 17 7M9 7h8v8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
              <button
                type="button"
                onClick={() => onWishlist(product)}
                aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                className={`grid h-12 w-12 place-items-center rounded-full border transition-colors ${
                  wishlisted ? 'border-ink bg-ink text-paper' : 'border-paper-line text-ink-soft hover:border-ink/40'
                }`}
              >
                <HeartIcon filled={wishlisted} />
              </button>
            </div>

            <p className="text-[11.5px] leading-relaxed text-ink-faint">
              You complete the purchase on {merchantHost}. Vibe is a discovery layer and does not sell or hold stock.
              {product.affiliateUrl ? ' This link may earn Vibe an affiliate commission at no extra cost to you.' : ''}
            </p>
          </div>
        </div>

        {product.buyingOptions?.length ? (
          <div className="border-t border-paper-line px-5 py-6 sm:px-7">
            <BuyingOptions options={product.buyingOptions} searchId={searchId} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
