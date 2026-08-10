'use client';

import { useState } from 'react';
import type { SearchSummary, ShoppingIntent, SourceOutcome } from '@/lib/types';

export function StreamStatus({
  message,
  outcomes,
  queries,
  busy,
}: {
  message: string;
  outcomes: SourceOutcome[];
  queries: string[];
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!busy && !outcomes.length) return null;

  return (
    <div className="vibe-card animate-fade-in p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2.5 text-[14px] font-medium text-ink">
          {busy ? (
            <span className="flex gap-1" aria-hidden>
              <span className="h-1.5 w-1.5 animate-pulsedot rounded-full bg-accent" />
              <span className="h-1.5 w-1.5 animate-pulsedot rounded-full bg-accent [animation-delay:200ms]" />
              <span className="h-1.5 w-1.5 animate-pulsedot rounded-full bg-accent [animation-delay:400ms]" />
            </span>
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
          )}
          {message}
        </p>
        {queries.length ? (
          <button type="button" onClick={() => setOpen((v) => !v)} className="text-[12.5px] text-ink-mute underline-offset-2 hover:text-ink hover:underline">
            {open ? 'Hide' : 'Show'} what Vibe searched for
          </button>
        ) : null}
      </div>

      {outcomes.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {outcomes.map((o) => (
            <span
              key={o.sourceId}
              title={o.message ?? `${o.productCount} products in ${o.latencyMs}ms`}
              className="inline-flex items-center gap-1.5 rounded-pill border border-paper-line bg-paper-warm px-2.5 py-1 text-[11.5px] text-ink-soft"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  o.status === 'ok' ? 'bg-accent' : o.status === 'empty' ? 'bg-ink-faint' : 'bg-amber-500'
                }`}
              />
              {o.sourceLabel}
              <span className="tabular-nums text-ink-faint">{o.productCount}</span>
            </span>
          ))}
        </div>
      ) : null}

      {open && queries.length ? (
        <ul className="mt-3 flex flex-wrap gap-1.5 border-t border-paper-line pt-3">
          {queries.map((q) => (
            <li key={q} className="rounded-lg bg-paper-sink px-2.5 py-1 text-[12px] text-ink-mute">
              {q}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function ResultsHeader({
  summary,
  intent,
  organicOnly,
  onToggleOrganic,
  onlyD2C,
  onToggleD2C,
}: {
  summary: SearchSummary;
  intent?: ShoppingIntent;
  organicOnly: boolean;
  onToggleOrganic: (v: boolean) => void;
  onlyD2C: boolean;
  onToggleD2C: (v: boolean) => void;
}) {
  return (
    <header className="space-y-4">
      <div>
        <h1 className="font-display text-[30px] leading-tight text-ink sm:text-[40px]">{summary.headline}</h1>
        {summary.subline ? <p className="mt-1.5 text-[14px] text-ink-mute">{summary.subline}</p> : null}
      </div>

      <p className="text-[14.5px] leading-relaxed text-ink-soft">
        Found <span className="font-semibold text-ink">{summary.totalProducts}</span> relevant products across{' '}
        <span className="font-semibold text-ink">{summary.sourcesSucceeded}</span> of {summary.sourcesQueried} sources.
        {intent?.weatherProfile?.note ? <span className="text-ink-mute"> {intent.weatherProfile.note}</span> : null}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Toggle label="Organic only" active={organicOnly} onChange={onToggleOrganic} hint="Hide every sponsored placement" />
        <Toggle label="Only D2C brands" active={onlyD2C} onChange={onToggleD2C} hint="Show only Indian direct-to-consumer storefronts" />
        {summary.mode === 'demo' ? (
          <span className="rounded-pill bg-amber-50 px-3 py-1.5 text-[12px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-300">
            Demo data — not real listings
          </span>
        ) : null}
      </div>
    </header>
  );
}

function Toggle({ label, active, onChange, hint }: { label: string; active: boolean; onChange: (v: boolean) => void; hint: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      title={hint}
      onClick={() => onChange(!active)}
      className={`inline-flex items-center gap-2 rounded-pill border px-3 py-1.5 text-[13px] font-medium transition-colors ${
        active ? 'border-ink bg-ink text-paper' : 'border-paper-line bg-paper text-ink-soft hover:border-ink/30'
      }`}
    >
      <span className={`h-3.5 w-6 rounded-full p-0.5 transition-colors ${active ? 'bg-paper/30' : 'bg-paper-sink'}`}>
        <span className={`block h-2.5 w-2.5 rounded-full transition-transform ${active ? 'translate-x-2.5 bg-paper' : 'bg-ink-faint'}`} />
      </span>
      {label}
    </button>
  );
}

export function RefineBar({
  chips,
  onRefine,
  busy,
}: {
  chips: string[];
  onRefine: (message: string) => void;
  busy: boolean;
}) {
  const [value, setValue] = useState('');

  return (
    <div className="space-y-3">
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {chips.map((chip) => (
          <button key={chip} type="button" disabled={busy} onClick={() => onRefine(chip)} className="vibe-chip shrink-0 disabled:opacity-50">
            {chip}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = value.trim();
          if (!v || busy) return;
          onRefine(v);
          setValue('');
        }}
        className="relative"
      >
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Tell Vibe how to adjust these results…"
          aria-label="Refine results"
          className="w-full rounded-pill border border-paper-line bg-paper py-3 pl-4 pr-24 text-[14px] text-ink placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-accent/30"
        />
        <button
          type="submit"
          disabled={busy || !value.trim()}
          className="absolute right-1.5 top-1.5 rounded-pill bg-ink px-4 py-1.5 text-[13px] font-medium text-paper transition-colors disabled:bg-ink/20 hover:enabled:bg-accent-deep"
        >
          Refine
        </button>
      </form>
    </div>
  );
}

export function ConversationLog({ messages }: { messages: { role: 'user' | 'vibe'; text: string }[] }) {
  if (!messages.length) return null;
  return (
    <ul className="space-y-2">
      {messages.slice(-4).map((m, i) => (
        <li
          key={`${m.role}-${i}-${m.text.slice(0, 12)}`}
          className={`animate-fade-up text-[13.5px] leading-relaxed ${
            m.role === 'user' ? 'text-ink' : 'text-ink-soft'
          }`}
        >
          <span className="vibe-label mr-2">{m.role === 'user' ? 'You' : 'Vibe'}</span>
          {m.text}
        </li>
      ))}
    </ul>
  );
}

export function ShortfallNotice({ summary, onRelax }: { summary: SearchSummary; onRelax: (s: string) => void }) {
  if (!summary.shortfall) return null;
  return (
    <div className="vibe-card border-amber-200 bg-amber-50/60 p-5">
      <p className="text-[14.5px] leading-relaxed text-ink">{summary.shortfall}</p>
      {summary.relaxationSuggestions?.length ? (
        <>
          <p className="mt-3 text-[13px] text-ink-soft">Would you like to try one of these?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {summary.relaxationSuggestions.map((s) => (
              <button key={s} type="button" onClick={() => onRelax(s)} className="vibe-chip bg-paper">
                {s}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function NoticeList({ notices }: { notices: { level: string; message: string }[] }) {
  const [open, setOpen] = useState(false);
  if (!notices.length) return null;
  const errors = notices.filter((n) => n.level === 'error');
  return (
    <div className="text-[12.5px] text-ink-mute">
      {errors.length ? <p className="mb-2 text-ink">{errors[0].message}</p> : null}
      <button type="button" onClick={() => setOpen((v) => !v)} className="underline-offset-2 hover:text-ink hover:underline">
        {open ? 'Hide' : 'Show'} source availability notes ({notices.length})
      </button>
      {open ? (
        <ul className="mt-2 space-y-1.5 border-l-2 border-paper-line pl-3">
          {notices.map((n, i) => (
            <li key={i} className="leading-relaxed">
              {n.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
