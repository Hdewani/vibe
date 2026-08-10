import type { IntentSlotSpec, OutfitSlot, ShoppingIntent } from '../types';

// ---------------------------------------------------------------------------
// Slot planning: turn a structured intent into the concrete "parts" Vibe needs
// to shop for. A fashion look needs outerwear/top/bottom; a skincare routine
// needs cleanser/serum/moisturiser/SPF. This is what makes the system
// generalise beyond the Switzerland example.
// ---------------------------------------------------------------------------

type SlotDraft = Omit<IntentSlotSpec, 'id'> & { id?: string };

const g = (i: ShoppingIntent) =>
  i.gender === 'men' ? 'men' : i.gender === 'kids' ? 'kids' : i.gender === 'unisex' ? 'unisex' : 'women';

const styleWord = (i: ShoppingIntent) => (i.style?.[0] ? `${i.style[0]} ` : '');

function fashionSlots(i: ShoppingIntent): SlotDraft[] {
  const who = g(i);
  const w = i.weatherProfile;
  const cold = Boolean(w?.cold);
  const cool = Boolean(w?.cool || w?.cold);
  const hot = Boolean(w?.hot);
  const rain = Boolean(w?.rainPossible);
  const occ = i.occasion;

  // Ethnic / festive / wedding looks are built around a single hero garment.
  if (occ === 'wedding' || occ === 'festive') {
    const hero: SlotDraft[] =
      who === 'women'
        ? [
            {
              label: 'Ethnic hero piece',
              slot: 'dress',
              required: true,
              budgetShare: 0.65,
              queries: [
                `women ${occ === 'wedding' ? 'wedding guest' : 'festive'} ethnic kurta set`,
                'women anarkali suit set',
                'women festive co-ord set ethnic',
                'women saree ready to wear',
              ],
            },
          ]
        : [
            {
              label: 'Ethnic hero piece',
              slot: 'top',
              required: true,
              budgetShare: 0.6,
              queries: ['men kurta ethnic festive', 'men nehru jacket kurta set', 'men bandhgala ethnic set'],
            },
          ];
    return [
      ...hero,
      {
        label: who === 'women' ? 'Bottom / dupatta' : 'Bottom',
        slot: 'bottom',
        required: false,
        budgetShare: 0.2,
        queries:
          who === 'women'
            ? ['women palazzo ethnic', 'women dupatta embroidered', 'women ethnic skirt']
            : ['men churidar pyjama ethnic', 'men ethnic trousers'],
      },
      {
        label: 'Footwear',
        slot: 'footwear',
        required: false,
        budgetShare: 0.15,
        queries: who === 'women' ? ['women juttis ethnic', 'women embellished flats'] : ['men mojari juttis', 'men ethnic loafers'],
      },
    ];
  }

  if (occ === 'gym') {
    return [
      { label: 'Training top', slot: 'top', required: true, budgetShare: 0.35, queries: [`${who} gym t-shirt dry fit`, `${who} training tank top`, `${who} sports top workout`] },
      { label: 'Training bottom', slot: 'bottom', required: true, budgetShare: 0.4, queries: who === 'women' ? ['women gym leggings high waist', 'women workout shorts'] : ['men gym shorts', 'men training joggers'] },
      { label: 'Layer', slot: 'outerwear', required: false, budgetShare: 0.25, queries: [`${who} training jacket lightweight`, `${who} sports hoodie`] },
    ];
  }

  if (occ === 'work') {
    return [
      { label: 'Shirt / top', slot: 'top', required: true, budgetShare: 0.3, queries: [`${who} formal shirt office`, `${who} ${styleWord(i)}workwear top`, who === 'women' ? 'women office blouse' : 'men office shirt slim fit'] },
      { label: 'Trousers', slot: 'bottom', required: true, budgetShare: 0.35, queries: [`${who} formal trousers office`, `${who} tailored pants`, who === 'women' ? 'women wide leg trousers work' : 'men chinos formal'] },
      { label: 'Blazer / layer', slot: 'outerwear', required: false, budgetShare: 0.25, queries: [`${who} blazer formal`, `${who} structured overshirt`] },
      { label: 'Shoes', slot: 'footwear', required: false, budgetShare: 0.1, queries: who === 'women' ? ['women formal block heels', 'women office loafers'] : ['men formal derby shoes', 'men office loafers'] },
    ];
  }

  if (hot && !cool) {
    return [
      { label: 'Top', slot: 'top', required: true, budgetShare: 0.35, queries: [`${who} ${styleWord(i)}cotton shirt summer`, `${who} linen top breathable`, `${who} relaxed t-shirt`] },
      { label: 'Bottom', slot: 'bottom', required: true, budgetShare: 0.35, queries: who === 'women' ? ['women linen trousers summer', 'women cotton shorts', 'women flowy midi skirt'] : ['men linen trousers', 'men cotton shorts', 'men relaxed chinos'] },
      { label: 'Footwear', slot: 'footwear', required: false, budgetShare: 0.2, queries: [`${who} casual sandals`, `${who} canvas sneakers`] },
      { label: 'Sun accessory', slot: 'accessory', required: false, budgetShare: 0.1, queries: [`${who} bucket hat`, `${who} sunglasses uv`] },
    ];
  }

  // Default: cool / temperate / travel-friendly layered look.
  const slots: SlotDraft[] = [
    {
      label: cold ? 'Outer layer' : 'Light layer',
      slot: 'outerwear',
      required: cool,
      budgetShare: cold ? 0.42 : 0.35,
      queries: cold
        ? [`${who} lightweight puffer jacket`, `${who} ${rain ? 'water resistant ' : ''}travel jacket`, `${who} longline coat winter`, `${who} fleece jacket`]
        : [`${who} ${styleWord(i)}jacket lightweight`, `${who} overshirt shacket`, `${who} denim jacket`],
    },
    {
      label: cold ? 'Warm mid layer' : 'Top',
      slot: 'top',
      required: true,
      budgetShare: cold ? 0.28 : 0.32,
      queries: cold
        ? [`${who} knit sweater`, `${who} turtleneck full sleeve top`, `${who} sweatshirt fleece`, `${who} thermal base layer`]
        : [`${who} ${styleWord(i)}full sleeve top`, `${who} casual shirt`, `${who} t-shirt`],
    },
    {
      label: 'Bottom',
      slot: 'bottom',
      required: true,
      budgetShare: 0.3,
      queries:
        who === 'women'
          ? ['women wide leg trousers', 'women straight fit jeans', 'women corduroy trousers']
          : ['men straight fit jeans', 'men chinos', 'men corduroy trousers'],
    },
    {
      label: 'Footwear',
      slot: 'footwear',
      required: false,
      budgetShare: 0.25,
      queries: [`${who} white sneakers casual`, `${who} ankle boots`, `${who} walking shoes comfortable`],
    },
    {
      label: cold ? 'Warm accessory' : 'Accessory',
      slot: 'accessory',
      required: false,
      budgetShare: 0.12,
      queries: cold ? [`${who} wool scarf muffler`, `${who} beanie cap winter`, `${who} winter gloves`] : [`${who} scarf stole`, `${who} cap`],
    },
  ];
  return slots;
}

function beautySlots(i: ShoppingIntent): SlotDraft[] {
  const q = i.rawQuery.toLowerCase();
  const concern = [
    ['acne', 'acne prone'],
    ['oily', 'oily skin'],
    ['dry', 'dry skin'],
    ['pigmentation', 'pigmentation dark spots'],
    ['ageing', 'anti ageing'],
    ['aging', 'anti ageing'],
    ['dull', 'dullness glow'],
    ['sensitive', 'sensitive skin'],
  ].find(([k]) => q.includes(k))?.[1];
  const tag = concern ? ` ${concern}` : '';

  const isHair = /hair|shampoo|conditioner|scalp|dandruff/.test(q);
  const isMakeup = /makeup|lipstick|foundation|kajal|mascara|blush|concealer/.test(q);

  if (isHair) {
    return [
      { label: 'Shampoo', slot: 'beauty', required: true, budgetShare: 0.35, queries: [`shampoo${tag}`, 'sulphate free shampoo'] },
      { label: 'Conditioner', slot: 'beauty', required: true, budgetShare: 0.3, queries: [`conditioner${tag}`, 'hair conditioner'] },
      { label: 'Treatment', slot: 'beauty', required: false, budgetShare: 0.35, queries: ['hair serum', 'hair oil', 'scalp serum'] },
    ];
  }
  if (isMakeup) {
    return [
      { label: 'Base', slot: 'beauty', required: true, budgetShare: 0.4, queries: ['foundation', 'bb cream', 'compact powder'] },
      { label: 'Eyes', slot: 'beauty', required: false, budgetShare: 0.25, queries: ['kajal', 'mascara', 'eyeliner'] },
      { label: 'Lips', slot: 'beauty', required: true, budgetShare: 0.35, queries: ['lipstick matte', 'lip crayon', 'lip balm tinted'] },
    ];
  }
  return [
    { label: 'Cleanser', slot: 'beauty', required: true, budgetShare: 0.22, queries: [`face wash${tag}`, `cleanser${tag}`, 'gentle face cleanser'] },
    { label: 'Treatment serum', slot: 'beauty', required: true, budgetShare: 0.33, queries: [`face serum${tag}`, concern ? `serum for ${concern}` : 'niacinamide serum', 'vitamin c serum'] },
    { label: 'Moisturiser', slot: 'beauty', required: true, budgetShare: 0.25, queries: [`moisturiser${tag}`, 'oil free gel moisturiser', 'face cream'] },
    { label: 'Sunscreen', slot: 'beauty', required: true, budgetShare: 0.2, queries: ['sunscreen spf 50', 'sunscreen gel no white cast'] },
  ];
}

function singleProductSlots(i: ShoppingIntent, explicit: OutfitSlot[]): SlotDraft[] {
  const who = g(i);
  const base = i.rawQuery
    .toLowerCase()
    .replace(/\b(under|below|less than|within|budget|upto|up to)\b.*$/, '')
    .replace(/[₹$£€]\s?\d[\d,]*(k|thousand)?/g, '')
    .replace(/\bfor my (wife|husband|sister|brother|mom|dad|friend|girlfriend|boyfriend)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const slot: OutfitSlot = explicit[0] ?? (i.domain === 'beauty' ? 'beauty' : i.domain === 'electronics' ? 'gadget' : i.domain === 'footwear' ? 'footwear' : 'other');

  const queries = [base];
  if (i.gender && !new RegExp(`\\b${who}\\b`).test(base)) queries.push(`${who} ${base}`);
  if (i.occasion && !base.includes(i.occasion)) queries.push(`${base} ${i.occasion}`);
  if (i.style?.[0]) queries.push(`${i.style[0]} ${base}`);

  return [
    {
      label: 'Best matches',
      slot,
      required: true,
      budgetShare: 1,
      queries: Array.from(new Set(queries.filter((q) => q.length > 2))).slice(0, 4),
    },
  ];
}

export function planSlots(intent: ShoppingIntent, explicitSlots: OutfitSlot[] = []): IntentSlotSpec[] {
  let drafts: SlotDraft[];

  if (intent.mode === 'products') {
    drafts = singleProductSlots(intent, explicitSlots);
  } else if (intent.domain === 'beauty') {
    drafts = beautySlots(intent);
  } else if (intent.domain === 'fashion' || intent.domain === 'footwear' || intent.domain === 'accessories' || intent.domain === 'general') {
    drafts = fashionSlots(intent);
  } else {
    drafts = singleProductSlots(intent, explicitSlots);
  }

  // If the user explicitly named categories, keep only those (plus required ones).
  if (explicitSlots.length && intent.mode === 'outfits') {
    const filtered = drafts.filter((d) => explicitSlots.includes(d.slot));
    if (filtered.length >= 2) drafts = filtered;
  }

  const counts: Record<string, number> = {};
  return drafts.map((d) => {
    counts[d.slot] = (counts[d.slot] ?? 0) + 1;
    return {
      ...d,
      id: `${d.slot}-${counts[d.slot]}`,
      queries: d.queries.filter(Boolean).slice(0, 4),
    };
  });
}
