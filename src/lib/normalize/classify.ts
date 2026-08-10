import { SLOT_KEYWORDS } from '../intent/lexicon';
import type { OutfitSlot } from '../types';

// Order matters: more specific garment families are tested first so that
// "denim jacket" classifies as outerwear rather than bottom.
const SLOT_ORDER: OutfitSlot[] = [
  'beauty', 'gadget', 'bag', 'footwear', 'outerwear', 'dress', 'innerwear', 'bottom', 'top', 'accessory',
];

const NEGATIVE: Partial<Record<OutfitSlot, string[]>> = {
  bottom: ['jacket', 'shirt', 'top', 'dress'],
  top: ['jacket', 'coat', 'trouser', 'pant', 'jean'],
};

/** Best-effort canonical slot for a product, from its text. Never guesses wildly. */
export function inferSlot(text: string): OutfitSlot | undefined {
  const hay = ` ${text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ')} `;
  for (const slot of SLOT_ORDER) {
    const keywords = SLOT_KEYWORDS[slot];
    const hit = keywords.find((k) => hay.includes(` ${k} `) || hay.includes(` ${k}s `) || hay.includes(`${k}-`));
    if (!hit) continue;
    const negatives = NEGATIVE[slot] ?? [];
    if (negatives.some((n) => hay.includes(n))) {
      // Ambiguous — let a later, more specific slot claim it.
      continue;
    }
    return slot;
  }
  // Second pass without the negative guard, so ambiguous items still classify.
  for (const slot of SLOT_ORDER) {
    if (SLOT_KEYWORDS[slot].some((k) => hay.includes(k))) return slot;
  }
  return undefined;
}

/** Coarse product-quality proxy from data completeness. Deterministic. */
export function dataCompleteness(fields: Record<string, unknown>): number {
  const keys = Object.keys(fields);
  if (!keys.length) return 0;
  const present = keys.filter((k) => {
    const v = fields[k];
    if (v === undefined || v === null || v === '') return false;
    if (Array.isArray(v)) return v.length > 0;
    return true;
  });
  return present.length / keys.length;
}
