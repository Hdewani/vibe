'use client';

import { useEffect, useRef, useState } from 'react';

const PLACEHOLDER = "I'm going to Switzerland in September and need stylish outfits under ₹3,000";

export const EXAMPLES = [
  'Wedding guest outfit under ₹5,000',
  'Minimal workwear wardrobe under ₹10,000',
  'Skincare routine for oily skin under ₹2,500',
  'Birthday gift for my wife under ₹5,000',
  'Gym outfits under ₹3,000',
];

export function SearchBox({
  onSubmit,
  busy,
  compact = false,
  initialValue = '',
}: {
  onSubmit: (query: string) => void;
  busy: boolean;
  compact?: boolean;
  initialValue?: string;
}) {
  const [value, setValue] = useState(initialValue);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!compact) ref.current?.focus();
  }, [compact]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, compact ? 120 : 200)}px`;
  }, [value, compact]);

  const submit = () => {
    const q = value.trim();
    if (!q || busy) return;
    onSubmit(q);
  };

  return (
    <div className="w-full">
      <div
        className={`group relative rounded-[24px] border border-paper-line bg-paper shadow-card transition-shadow focus-within:shadow-lift ${
          compact ? 'px-4 py-3' : 'px-5 py-5 sm:px-6 sm:py-6'
        }`}
      >
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={compact ? 1 : 2}
          placeholder={PLACEHOLDER}
          aria-label="Describe what you are shopping for"
          className={`w-full resize-none bg-transparent pr-12 text-ink placeholder:text-ink-faint focus:outline-none ${
            compact ? 'text-[15px] leading-6' : 'text-[17px] leading-7 sm:text-[19px] sm:leading-8'
          }`}
        />
        <button
          type="button"
          onClick={submit}
          disabled={busy || !value.trim()}
          aria-label="Search"
          className={`absolute grid place-items-center rounded-full bg-ink text-paper transition-all
                      disabled:cursor-not-allowed disabled:bg-ink/20 hover:enabled:bg-accent-deep ${
                        compact ? 'right-3 top-2.5 h-9 w-9' : 'right-4 bottom-4 h-11 w-11 sm:right-5 sm:bottom-5'
                      }`}
        >
          {busy ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-paper/40 border-t-paper" />
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M12 19V5M5 12l7-7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
      </div>
      {!compact ? (
        <p className="mt-3 px-1 text-[12.5px] text-ink-faint">
          Describe the situation, not the product. Vibe works out the rest.
        </p>
      ) : null}
    </div>
  );
}

export function ExampleChips({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {EXAMPLES.map((example) => (
        <button key={example} type="button" onClick={() => onPick(example)} className="vibe-chip">
          {example}
        </button>
      ))}
    </div>
  );
}
