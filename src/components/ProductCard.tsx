'use client';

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
import type { Product } from '@/lib/types';

export function ProductCard({
  product,
  onOpen,
  onWishlist,
  wishlisted,
  compact = false,
}: {
  product: Product;
  onOpen: (product: Product) => void;
  onWishlist: (product: Product) => void;
  wishlisted: boolean;
  compact?: boolean;
}) {
  const sponsored = product.listing === 'SPONSORED';

  return (
    <article
      className={`vibe-card vibe-card-hover group flex flex-col overflow-hidden ${
        sponsored ? 'ring-1 ring-amber-200' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => onOpen(product)}
        className="relative block w-full overflow-hidden bg-paper-sink text-left"
        aria-label={`View details for ${product.title}`}
      >
        <ProductImage
          product={product}
          className={`w-full transition-transform duration-500 group-hover:scale-[1.03] ${compact ? 'h-44' : 'h-64 sm:h-72'}`}
        />
        <span className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {sponsored ? <SponsoredTag /> : null}
        </span>
        <span className="absolute right-3 top-3">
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
            className={`grid h-9 w-9 place-items-center rounded-full backdrop-blur transition-colors ${
              wishlisted ? 'bg-ink text-paper' : 'bg-paper/85 text-ink-soft hover:bg-paper'
            }`}
          >
            <HeartIcon filled={wishlisted} />
          </span>
        </span>
      </button>

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <SourceBadge product={product} />
          {product.match ? <MatchBadge score={product.match.score} /> : null}
        </div>

        {product.brand ? <p className="vibe-label">{product.brand}</p> : null}

        <button type="button" onClick={() => onOpen(product)} className="text-left">
          <h3 className="line-clamp-2 text-[15px] font-medium leading-snug text-ink hover:underline">{product.title}</h3>
        </button>

        <PriceBlock product={product} />

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <AvailabilityNote product={product} />
          <PriceFreshness product={product} />
        </div>

        {product.match ? (
          <p className="mt-0.5 line-clamp-3 text-[13px] leading-relaxed text-ink-soft">
            <span className="font-medium text-ink">Why: </span>
            {product.match.explanation}
          </p>
        ) : null}

        <div className="mt-auto flex items-center justify-between gap-3 pt-2">
          <TrustBadge product={product} />
          <button
            type="button"
            onClick={() => onOpen(product)}
            className="rounded-pill border border-ink/15 px-3.5 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:border-ink/40"
          >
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
