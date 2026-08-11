'use client';

import { useEffect, useState } from 'react';
import { formatINR, trackOffer } from '@/lib/client/api';
import type { Offer } from '@/lib/offers/types';

// ---------------------------------------------------------------------------
// Promotional components.
//
// Design rule: only render fields that actually exist. A missing minimum order
// or expiry produces nothing — never "no minimum" or a fake countdown.
// Disclosure rule: every surface states who funds the offer.
// ---------------------------------------------------------------------------

export type DecoratedOffer = Offer & {
  providerLabel?: string;
  expiryLabel?: string | null;
  urgent?: boolean;
};

const PROVIDER_LABEL: Record<Offer['provider'], string> = {
  vibe: 'Vibe offer',
  merchant: 'Merchant offer',
  bank: 'Bank offer',
  affiliate: 'Affiliate promotion',
};

export function offerHeadline(offer: Offer): string {
  if (offer.kind === 'free_shipping') return 'Free shipping';
  if (offer.discountValue === undefined) return offer.title;
  const isPercent = ['percentage_discount', 'category', 'brand', 'bank_offer'].includes(offer.kind);
  return isPercent ? `${offer.discountValue}% OFF` : `${formatINR(offer.discountValue)} OFF`;
}

export function ProviderTag({ offer }: { offer: DecoratedOffer }) {
  const label = offer.providerLabel ?? PROVIDER_LABEL[offer.provider];
  return (
    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-gold-deep/70">
      {label}
      {offer.sponsored ? (
        <span className="rounded-pill bg-flag-sponsoredsoft px-1.5 py-0.5 text-[9.5px] tracking-[0.1em] text-flag-sponsored ring-1 ring-inset ring-amber-300/70">
          Sponsored offer
        </span>
      ) : null}
    </span>
  );
}

export function CouponCode({ offer, source }: { offer: DecoratedOffer; source?: string }) {
  const [copied, setCopied] = useState(false);
  if (!offer.code) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(offer.code!);
    } catch {
      /* clipboard blocked — the code is still visible on screen */
    }
    setCopied(true);
    trackOffer('offer_code_copied', offer.id, source);
    setTimeout(() => setCopied(false), 2200);
  };

  return (
    <button type="button" onClick={copy} className="coupon-code transition-colors hover:bg-paper" aria-label={`Copy code ${offer.code}`}>
      {offer.code}
      <span className={`text-[11px] font-semibold tracking-normal ${copied ? 'text-accent' : 'text-gold-deep/60'}`}>
        {copied ? '✓ Code copied' : 'Copy'}
      </span>
    </button>
  );
}

/** Compact badge for product cards. */
export function OfferBadge({ offer, saving }: { offer: DecoratedOffer; saving?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-pill border border-gold-line bg-gold-soft px-2.5 py-1 text-[11.5px] font-semibold text-gold-deep">
      {saving ? `Extra ${formatINR(saving)} OFF` : offerHeadline(offer)}
      {offer.code ? <span className="font-mono text-[10.5px] tracking-[0.08em] opacity-80">{offer.code}</span> : null}
    </span>
  );
}

/** Full offer card — homepage, drawer, results. */
export function OfferCard({
  offer,
  source,
  onShop,
  compact = false,
}: {
  offer: DecoratedOffer;
  source?: string;
  onShop?: () => void;
  compact?: boolean;
}) {
  useEffect(() => {
    trackOffer('offer_impression', offer.id, source);
  }, [offer.id, source]);

  const expiry = offer.expiryLabel ?? null;

  return (
    <div className={`offer-surface ${compact ? 'p-4' : 'p-5 sm:p-6'}`}>
      <div className="relative z-[1] flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <ProviderTag offer={offer} />
          <h3 className={`font-display leading-tight text-ink ${compact ? 'text-[19px]' : 'text-[22px] sm:text-[26px]'}`}>
            {offer.title}
          </h3>
          {offer.description ? (
            <p className="max-w-md text-[13px] leading-relaxed text-ink-soft">{offer.description}</p>
          ) : null}

          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[12px] text-ink-mute">
            {offer.minimumOrderValue ? <li>Minimum order {formatINR(offer.minimumOrderValue)}</li> : null}
            {offer.maxDiscount ? <li>Up to {formatINR(offer.maxDiscount)}</li> : null}
            {expiry ? (
              <li className={offer.urgent ? 'font-semibold text-gold-deep' : ''}>
                {offer.urgent ? '⏰ ' : ''}
                {expiry}
              </li>
            ) : null}
          </ul>
        </div>

        <div className="flex shrink-0 flex-col items-start gap-2.5">
          <CouponCode offer={offer} source={source} />
          {onShop ? (
            <button type="button" onClick={onShop} className="vibe-btn w-full">
              Start shopping
            </button>
          ) : null}
        </div>
      </div>

      {offer.terms && !compact ? (
        <p className="relative z-[1] mt-4 border-t border-gold-line/60 pt-3 text-[11px] leading-relaxed text-ink-faint">
          {offer.terms}
        </p>
      ) : null}
    </div>
  );
}

/** Homepage hero banner — present but never in the way. */
export function OfferBanner({ offer, onShop }: { offer: DecoratedOffer; onShop: () => void }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <div className="relative animate-fade-up">
      <OfferCard offer={offer} source="homepage" onShop={onShop} />
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss offer"
        className="absolute right-3 top-3 z-[2] grid h-7 w-7 place-items-center rounded-full text-gold-deep/50 transition-colors hover:bg-white/60 hover:text-gold-deep"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

/** Slim inline strip for the results page. */
export function OfferStrip({ offer, source }: { offer: DecoratedOffer; source?: string }) {
  useEffect(() => {
    trackOffer('offer_impression', offer.id, source);
  }, [offer.id, source]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-gold-line bg-gold-soft/60 px-4 py-3">
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px] text-ink">
        <span className="text-[15px]">🎁</span>
        <span className="font-medium">{offer.title}</span>
        {offer.expiryLabel ? <span className="text-[12px] text-ink-mute">· {offer.expiryLabel}</span> : null}
        <ProviderTag offer={offer} />
      </p>
      <CouponCode offer={offer} source={source} />
    </div>
  );
}

/** All currently-usable offers. */
export function OfferDrawer({
  open,
  offers,
  onClose,
}: {
  open: boolean;
  offers: DecoratedOffer[];
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <aside className="flex h-full w-full max-w-md flex-col bg-paper shadow-modal" onClick={(e) => e.stopPropagation()} aria-label="Offers">
        <header className="flex items-center justify-between border-b border-paper-line px-5 py-4">
          <div>
            <h2 className="font-display text-[22px] text-ink">Offers for you</h2>
            <p className="text-[12.5px] text-ink-mute">{offers.length} available right now</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close offers" className="grid h-9 w-9 place-items-center rounded-full text-ink-mute hover:bg-paper-sink hover:text-ink">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {offers.length ? (
            offers.map((o) => <OfferCard key={o.id} offer={o} source="drawer" compact />)
          ) : (
            <p className="px-2 py-10 text-center text-[14px] leading-relaxed text-ink-mute">
              No offers apply to you right now. Vibe only shows promotions it has verified — you won&rsquo;t find
              filler coupons here.
            </p>
          )}
        </div>
        <footer className="border-t border-paper-line p-4">
          <p className="text-[11.5px] leading-relaxed text-ink-faint">
            Vibe offers are funded by Vibe. Merchant and bank offers are labelled as such and are applied by the
            merchant at their own checkout.
          </p>
        </footer>
      </aside>
    </div>
  );
}
