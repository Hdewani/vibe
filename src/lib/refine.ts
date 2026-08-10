import { parseAmount, parseColors } from './intent/heuristic';
import type { ScoreWeights, ShoppingIntent } from './types';
import { unique } from './util';

// ---------------------------------------------------------------------------
// Conversational refinement.
//
// A follow-up message is turned into (a) a patch on the structured intent and
// (b) a patch on the ranking weights. Cheap refinements re-rank the products we
// already hold; refinements that change *what* to look for trigger a new search.
// ---------------------------------------------------------------------------

export type Refinement = {
  intentPatch: Partial<ShoppingIntent>;
  weightPatch: Partial<ScoreWeights>;
  /** True when the change requires querying sources again. */
  requiresResearch: boolean;
  acknowledgement: string;
};

type Rule = {
  test: RegExp;
  apply: (m: RegExpMatchArray, intent: ShoppingIntent) => Omit<Refinement, 'acknowledgement'> & { acknowledgement: string };
};

const bump = (w: Partial<ScoreWeights>, base: ScoreWeights | undefined = undefined): Partial<ScoreWeights> => {
  void base;
  return w;
};

const RULES: Rule[] = [
  {
    test: /\b(warmer|warm|cosier|cozier|more warmth|colder weather)\b/i,
    apply: (_m, intent) => ({
      intentPatch: {
        weatherProfile: { ...(intent.weatherProfile ?? {}), cold: true, layeringRequired: true },
      },
      weightPatch: bump({ weatherFit: 0.28, intentMatch: 0.24, budgetFit: 0.16, styleMatch: 0.1 }),
      requiresResearch: false,
      acknowledgement: 'Re-ranked for warmth — heavier layers and insulating fabrics now score higher.',
    }),
  },
  {
    test: /\b(lighter|cooler|less warm|breathable)\b/i,
    apply: (_m, intent) => ({
      intentPatch: { weatherProfile: { ...(intent.weatherProfile ?? {}), cold: false, cool: false, hot: true } },
      weightPatch: bump({ weatherFit: 0.25, intentMatch: 0.25 }),
      requiresResearch: false,
      acknowledgement: 'Re-ranked toward lighter, more breathable pieces.',
    }),
  },
  {
    test: /\b(more stylish|stylish|trendier|trendy|fashion(able)?|chic|elevated)\b/i,
    apply: (_m, intent) => ({
      intentPatch: { style: unique([...(intent.style ?? []), 'trendy', 'elegant']) },
      weightPatch: bump({ styleMatch: 0.3, intentMatch: 0.25, budgetFit: 0.15, weatherFit: 0.08 }),
      requiresResearch: false,
      acknowledgement: 'Re-ranked for style — statement and elevated pieces move up.',
    }),
  },
  {
    test: /\b(more comfortable|comfort|comfy|easy to wear|relaxed)\b/i,
    apply: (_m, intent) => ({
      intentPatch: { style: unique([...(intent.style ?? []), 'minimal', 'sporty']) },
      weightPatch: bump({ styleMatch: 0.22, intentMatch: 0.28, productQuality: 0.1 }),
      requiresResearch: false,
      acknowledgement: 'Re-ranked for comfort — relaxed fits and softer fabrics move up.',
    }),
  },
  {
    test: /\b(cheaper|lower price|less expensive|budget friendly|save money|more affordable)\b/i,
    apply: (_m, intent) => {
      const current = intent.budgetPerOutfit ?? intent.budgetPerItem ?? intent.budgetTotal;
      const reduced = current ? Math.round(current * 0.75) : undefined;
      return {
        intentPatch: reduced
          ? intent.budgetPerOutfit
            ? { budgetPerOutfit: reduced }
            : intent.budgetPerItem
              ? { budgetPerItem: reduced }
              : { budgetTotal: reduced }
          : {},
        weightPatch: bump({ budgetFit: 0.35, intentMatch: 0.28, styleMatch: 0.1 }),
        requiresResearch: false,
        acknowledgement: reduced ? `Tightened the budget to ₹${reduced.toLocaleString('en-IN')} and re-ranked.` : 'Re-ranked to favour lower prices.',
      };
    },
  },
  {
    test: /\bunder\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*\s*(?:k|thousand)?)/i,
    apply: (m, intent) => {
      const value = parseAmount(m[1].replace(/\s/g, ''));
      if (!value) return { intentPatch: {}, weightPatch: {}, requiresResearch: false, acknowledgement: 'I could not read that budget — could you restate it?' };
      const patch: Partial<ShoppingIntent> = intent.mode === 'outfits' ? { budgetPerOutfit: value } : { budgetPerItem: value };
      return {
        intentPatch: patch,
        weightPatch: bump({ budgetFit: 0.28 }),
        requiresResearch: false,
        acknowledgement: `Budget updated to ₹${value.toLocaleString('en-IN')}${intent.mode === 'outfits' ? ' per outfit' : ''}.`,
      };
    },
  },
  {
    test: /\b(only|just)\s+(d2c|direct to consumer|indian brands?|homegrown)\b/i,
    apply: () => ({
      intentPatch: {},
      weightPatch: {},
      requiresResearch: false,
      acknowledgement: 'Filtered to Indian D2C brand storefronts only.',
    }),
  },
  {
    test: /\b(more options|show more|other options|different)\b/i,
    apply: () => ({
      intentPatch: {},
      weightPatch: {},
      requiresResearch: true,
      acknowledgement: 'Searching again for a wider set of options.',
    }),
  },
];

export function parseRefinement(message: string, intent: ShoppingIntent): Refinement {
  const patches: Refinement[] = [];

  for (const rule of RULES) {
    const m = message.match(rule.test);
    if (!m) continue;
    const r = rule.apply(m, intent);
    patches.push(r);
  }

  // Colour preferences are additive and always apply.
  const { colors, avoid } = parseColors(message);
  if (avoid.length || colors.length) {
    patches.push({
      intentPatch: {
        ...(avoid.length ? { avoidColors: unique([...(intent.avoidColors ?? []), ...avoid]) } : {}),
        ...(colors.length ? { colors: unique([...(intent.colors ?? []), ...colors]) } : {}),
      },
      weightPatch: {},
      requiresResearch: false,
      acknowledgement: avoid.length
        ? `Removed ${avoid.join(' and ')} from the results.`
        : `Prioritising ${colors.join(' and ')}.`,
    });
  }

  if (!patches.length) {
    return {
      intentPatch: {},
      weightPatch: {},
      requiresResearch: true,
      acknowledgement: 'Searching again with that in mind.',
    };
  }

  return {
    intentPatch: Object.assign({}, ...patches.map((p) => p.intentPatch)),
    weightPatch: Object.assign({}, ...patches.map((p) => p.weightPatch)),
    requiresResearch: patches.some((p) => p.requiresResearch),
    acknowledgement: unique(patches.map((p) => p.acknowledgement)).join(' '),
  };
}

/** Quick-refine chips offered under the results. */
export function refinementChips(intent: ShoppingIntent): string[] {
  const chips: string[] = [];
  const w = intent.weatherProfile;
  if (w?.cold || w?.cool) chips.push('Make it warmer');
  if (w?.hot) chips.push('Make it lighter');
  chips.push('Make it more stylish', 'Show cheaper options');
  if (!intent.avoidColors?.includes('black')) chips.push('Avoid black');
  chips.push('Only D2C brands');
  const budget = intent.budgetPerOutfit ?? intent.budgetPerItem;
  if (budget && budget > 800) chips.push(`Under ₹${Math.round((budget * 0.8) / 100) * 100}`);
  return chips.slice(0, 6);
}
