'use client';

import type { Product } from '@/lib/types';
import { formatINR, timeAgo } from '@/lib/client/api';

// ---------------------------------------------------------------------------
// Shared presentational atoms. Everything that makes a claim about a product
// (stock, price freshness, trust, sponsorship) lives here so the honesty rules
// are enforced in one place.
// ---------------------------------------------------------------------------

export function MatchBadge({ score, size = 'sm' }: { score: number; size?: 'sm' | 'lg' }) {
  const tone = score >= 80 ? 'text-accent-deep bg-accent-soft' : score >= 60 ? 'text-ink-soft bg-paper-sink' : 'text-ink-mute bg-paper-sink';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-pill font-semibold tabular-nums ${tone} ${
        size === 'lg' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-[11px]'
      }`}
      title="Vibe Match — how well this fits your request, on a deterministic 8-factor score"
    >
      {score}% Vibe Match
    </span>
  );
}

export function SourceBadge({ product }: { product: Product }) {
  const isDemo = product.dataOrigin === 'demo';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-1 text-[11px] font-medium ${
        isDemo ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-paper-line bg-paper-warm text-ink-soft'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isDemo ? 'bg-amber-500' : 'bg-accent'}`} />
      {isDemo ? 'Demo data' : product.sourceLabel}
    </span>
  );
}

export function SponsoredTag() {
  return (
    <span className="inline-flex items-center rounded-pill bg-flag-sponsoredsoft px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-flag-sponsored ring-1 ring-inset ring-amber-300/70">
      Sponsored
    </span>
  );
}

/**
 * Availability wording is deliberately conservative: we only say "In stock"
 * when the merchant itself told us so in this response.
 */
export function AvailabilityNote({ product, className = '' }: { product: Product; className?: string }) {
  if (product.availability === 'in_stock') {
    return (
      <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium text-accent-deep ${className}`}>
        <span className="h-1.5 w-1.5 rounded-full bg-accent" />
        In stock at {product.sourceLabel}
      </span>
    );
  }
  if (product.availability === 'out_of_stock') {
    return <span className={`text-[12px] font-medium text-ink-mute ${className}`}>Currently out of stock</span>;
  }
  return (
    <span className={`text-[12px] text-ink-mute ${className}`} title="This source does not publish live stock data">
      Availability may have changed
    </span>
  );
}

export function PriceBlock({ product, large = false }: { product: Product; large?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <span className={`font-semibold tabular-nums text-ink ${large ? 'text-2xl' : 'text-[15px]'}`}>
        {formatINR(product.price)}
      </span>
      {product.mrp && product.mrp > product.price ? (
        <>
          <span className={`text-ink-faint line-through tabular-nums ${large ? 'text-base' : 'text-[13px]'}`}>
            {formatINR(product.mrp)}
          </span>
          {product.discountPercent ? (
            <span className={`font-semibold text-accent ${large ? 'text-sm' : 'text-[12px]'}`}>
              {product.discountPercent}% off
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function PriceFreshness({ product }: { product: Product }) {
  return (
    <span className="text-[11px] text-ink-faint" title={`Checked at ${new Date(product.lastCheckedAt).toLocaleString()}`}>
      Price checked {timeAgo(product.lastCheckedAt)}
    </span>
  );
}

export function TrustBadge({ product }: { product: Product }) {
  const trust = product.trust;
  if (!trust || trust.score === null) {
    return <span className="text-[12px] text-ink-faint">Trust data unavailable</span>;
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-soft"
      title={trust.factors.map((f) => `${f.label}: ${f.value}`).join('\n')}
    >
      <ShieldIcon />
      Vibe Trust: {trust.score.toFixed(1)}/10
    </span>
  );
}

function ShieldIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 2.5 20 6v6c0 5-3.4 8.4-8 9.5C7.4 20.4 4 17 4 12V6l8-3.5Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="m8.8 12.2 2.1 2.1 4.3-4.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} aria-hidden>
      <path
        d="M12 20s-7.5-4.6-7.5-9.4A4.1 4.1 0 0 1 12 7.9a4.1 4.1 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ArrowIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ProductImage({ product, className = '' }: { product: Product; className?: string }) {
  const src = product.images[0];
  if (!src) {
    return (
      <div className={`flex items-center justify-center bg-paper-sink ${className}`}>
        <span className="px-4 text-center text-[11px] leading-relaxed text-ink-faint">
          No image published
          <br />
          by {product.sourceLabel}
        </span>
      </div>
    );
  }
  return (
    // Merchant imagery is hot-linked from the merchant's own CDN, never re-hosted.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={product.title}
      loading="lazy"
      className={`object-cover ${className}`}
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).style.visibility = 'hidden';
      }}
    />
  );
}

export function WhyBlock({ text, compact = false }: { text: string; compact?: boolean }) {
  return (
    <div className={`rounded-xl bg-paper-warm px-3 py-2.5 ${compact ? '' : 'sm:px-4'}`}>
      <p className="vibe-label mb-1">Why Vibe recommends this</p>
      <p className="text-[13px] leading-relaxed text-ink-soft">{text}</p>
    </div>
  );
}
