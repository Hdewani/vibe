'use client';

import { effectivePriceOf, formatINR } from '@/lib/client/api';
import type { Product } from '@/lib/types';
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
} from './atoms';
import { OfferBadge } from './offers';

export function ProductCard({
  product,
  onOpen,
  onWishlist,
  wishlisted,
  onCompare,
  comparing,
  compact = false,
}: {
  product: Product;
  onOpen: (product: Product) => void;
  onWishlist: (product: Product) => void;
  wishlisted: boolean;
  onCompare?: (product: Product) => void;
  comparing?: boolean;
  compact?: boolean;
}) {
  const sponsored = product.listing === 'SPONSORED';
  const { price: effective, saving, sourceLabel } = effectivePriceOf(product);
  const bestOffer = product.buyingOptions?.find((o) => o.isBest)?.bestOffer ?? product.appliedOffers?.[0];
  const merchantCount = product.buyingOptions?.length ?? 1;

  return (
    <article
      className={`vibe-card vibe-card-hover group relative flex flex-col overflow-hidden ${
        sponsored ? 'ring-1 ring-amber-200' : ''
      } ${comparing ? 'ring-2 ring-accent' : ''}`}
    >
      <button
        type="button"
        onClick={() => onOpen(product)}
        className="relative block w-full overflow-hidden bg-paper-sink text-left"
        aria-label={`View details for ${product.title}`}
      >
        <ProductImage
          product={product}
          className={`w-full transition-transform duration-[600ms] ease-out group-hover:scale-[1.04] ${
            compact ? 'h-44' : 'h-64 sm:h-[290px]'
          }`}
        />
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/15 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        <span className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {sponsored ? <SponsoredTag /> : null}
          {bestOffer ? <OfferBadge offer={bestOffer.offer} saving={saving || undefined} /> : null}
        </span>

        <span className="absolute right-3 top-3 flex flex-col gap-1.5">
          <span
            role="button"
            tabIndex={0}
            aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
            onClick={(e) => {
              e.stopPropagation();
              onWishlist(product);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onWishlist(product);
              }
            }}
            className={`grid h-9 w-9 place-items-center rounded-full backdrop-blur transition-all duration-200 hover:scale-105 ${
              wishlisted ? 'bg-ink text-paper' : 'bg-paper/85 text-ink-soft hover:bg-paper'
            }`}
          >
            <HeartIcon filled={wishlisted} />
          </span>

          {onCompare ? (
            <span
              role="button"
              tabIndex={0}
              aria-label={comparing ? 'Remove from comparison' : 'Add to comparison'}
              title={comparing ? 'Remove from comparison' : 'Add to comparison'}
              onClick={(e) => {
                e.stopPropagation();
                onCompare(product);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onCompare(product);
                }
              }}
              className={`grid h-9 w-9 place-items-center rounded-full opacity-0 backdrop-blur transition-all duration-200 hover:scale-105 focus:opacity-100 group-hover:opacity-100 ${
                comparing ? 'bg-accent text-paper opacity-100' : 'bg-paper/85 text-ink-soft hover:bg-paper'
              }`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M9 4v16M15 4v16M4 9h16M4 15h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </span>
          ) : null}
        </span>
      </button>

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <SourceBadge product={product} />
          {product.match ? <MatchBadge score={product.match.score} /> : null}
        </div>

        {product.brand ? <p className="vibe-label">{product.brand}</p> : null}

        <button type="button" onClick={() => onOpen(product)} className="text-left">
          <h3 className="line-clamp-2 text-[15px] font-medium leading-snug text-ink transition-colors group-hover:text-accent-deep">
            {product.title}
          </h3>
        </button>

        <div className="space-y-1">
          <PriceBlock product={product} />
          {saving > 0 ? (
            <p className="text-[12.5px] font-medium text-gold-deep">
              {formatINR(effective)} after offer at {sourceLabel}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <AvailabilityNote product={product} />
          <PriceFreshness product={product} />
        </div>

        {merchantCount > 1 ? (
          <button
            type="button"
            onClick={() => onOpen(product)}
            className="self-start rounded-pill bg-paper-sink px-2.5 py-1 text-[11.5px] font-medium text-ink-soft transition-colors hover:bg-paper-deep"
          >
            Sold at {merchantCount} stores — compare where to buy →
          </button>
        ) : null}

        {product.match ? (
          <p className="mt-0.5 line-clamp-3 text-[13px] leading-relaxed text-ink-soft">
            <span className="font-medium text-ink">Why: </span>
            {product.match.explanation}
          </p>
        ) : null}

        <div className="mt-auto flex items-center justify-between gap-3 pt-2">
          <TrustBadge product={product} />
          <button type="button" onClick={() => onOpen(product)} className="vibe-btn-ghost">
            View product
          </button>
        </div>
      </div>
    </article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="vibe-card overflow-hidden">
      <div className="vibe-skeleton h-64 w-full" />
      <div className="space-y-3 p-4">
        <div className="vibe-skeleton h-3 w-24 rounded" />
        <div className="vibe-skeleton h-4 w-full rounded" />
        <div className="vibe-skeleton h-4 w-2/3 rounded" />
        <div className="vibe-skeleton h-5 w-20 rounded" />
      </div>
    </div>
  );
}
