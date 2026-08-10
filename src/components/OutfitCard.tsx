'use client';

import { formatINR } from '@/lib/client/api';
import type { Outfit, Product } from '@/lib/types';
import { MatchBadge, ProductImage, SourceBadge } from './atoms';

export function OutfitCard({
  outfit,
  index,
  onOpenProduct,
  onSave,
  saved,
}: {
  outfit: Outfit;
  index: number;
  onOpenProduct: (p: Product) => void;
  onSave: (o: Outfit) => void;
  saved: boolean;
}) {
  return (
    <section className="vibe-card animate-fade-up overflow-hidden" style={{ animationDelay: `${index * 70}ms` }}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-b border-paper-line px-5 py-4 sm:px-6">
        <div>
          <h3 className="font-display text-[22px] leading-tight text-ink sm:text-[25px]">
            Outfit {index + 1} — {outfit.name}
          </h3>
          <p className="mt-1 text-[13px] text-ink-mute">
            {outfit.items.length} item{outfit.items.length > 1 ? 's' : ''} ·{' '}
            <span className="font-semibold tabular-nums text-ink">{formatINR(outfit.total)}</span>
            {outfit.budget ? (
              outfit.withinBudget ? (
                <span className="text-accent"> · {formatINR(outfit.budget - outfit.total)} under budget</span>
              ) : (
                <span className="text-amber-700"> · {formatINR(outfit.total - outfit.budget)} over your budget</span>
              )
            ) : null}
          </p>
        </div>
        <MatchBadge score={outfit.matchScore} size="lg" />
      </header>

      <div className="grid grid-cols-2 gap-px bg-paper-line sm:grid-cols-4">
        {outfit.items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onOpenProduct(item)}
            className="group bg-paper text-left transition-colors hover:bg-paper-warm"
          >
            <ProductImage product={item} className="h-40 w-full sm:h-52" />
            <div className="space-y-1 p-3">
              <p className="vibe-label truncate">{item.brand ?? item.sourceLabel}</p>
              <p className="line-clamp-2 text-[13px] leading-snug text-ink group-hover:underline">{item.title}</p>
              <p className="text-[13px] font-semibold tabular-nums text-ink">{formatINR(item.price)}</p>
            </div>
          </button>
        ))}
      </div>

      <div className="space-y-4 px-5 py-4 sm:px-6">
        <div className="rounded-xl bg-paper-warm px-4 py-3">
          <p className="vibe-label mb-1">Why this works</p>
          <p className="text-[13.5px] leading-relaxed text-ink-soft">{outfit.explanation}</p>
        </div>

        <ul className="space-y-1.5">
          {outfit.items.map((item) => (
            <li key={`${item.id}-line`} className="flex items-center justify-between gap-3 text-[13px]">
              <span className="flex min-w-0 items-center gap-2">
                <SourceBadge product={item} />
                <span className="truncate text-ink-soft">{item.title}</span>
              </span>
              <span className="shrink-0 font-medium tabular-nums text-ink">{formatINR(item.price)}</span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onSave(outfit)}
            className={`rounded-pill px-4 py-2 text-[13px] font-medium transition-colors ${
              saved ? 'bg-ink text-paper' : 'border border-ink/15 text-ink hover:border-ink/40'
            }`}
          >
            {saved ? 'Outfit saved' : 'Save outfit'}
          </button>
          <span className="text-[12px] text-ink-faint">
            Each piece is bought from its own merchant — Vibe does not sell anything.
          </span>
        </div>
      </div>
    </section>
  );
}
