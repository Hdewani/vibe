import type { Gender, OutfitSlot } from '../types';

// ---------------------------------------------------------------------------
// Indian D2C brand registry.
//
// Every brand here is a Shopify storefront that publishes its own product data
// through Shopify's PUBLIC, DOCUMENTED JSON endpoints:
//   • /products.json           — the storefront product feed
//   • /search/suggest.json     — the storefront's own predictive-search API
//
// These are first-party merchant endpoints intended for storefront clients.
// We request them politely (bounded concurrency, caching, identifying UA) and
// we do not crawl HTML, bypass auth, or ignore robots directives.
//
// `verified` is set by `npm run check:sources`, which probes each brand live.
// Brands that stop responding are reported as degraded in the admin dashboard
// rather than silently replaced with fake data.
// ---------------------------------------------------------------------------

export type BrandEntry = {
  id: string;
  label: string;
  host: string;
  genders: Gender[];
  slots: OutfitSlot[];
  /** Rough positioning, used only as a weak prior for trust scoring. */
  tier?: 'established' | 'emerging';
  notes?: string;
};

export const D2C_BRANDS: BrandEntry[] = [
  // --- Women's & unisex fashion -------------------------------------------
  { id: 'freakins', label: 'Freakins', host: 'freakins.com', genders: ['women'], slots: ['bottom', 'top', 'dress', 'outerwear'], tier: 'emerging' },
  { id: 'thelabellife', label: 'The Label Life', host: 'www.thelabellife.com', genders: ['women'], slots: ['top', 'bottom', 'dress', 'outerwear', 'accessory', 'bag'], tier: 'established' },
  { id: 'offduty', label: 'Offduty India', host: 'offduty.in', genders: ['women'], slots: ['top', 'bottom', 'dress', 'outerwear'], tier: 'emerging' },
  { id: 'littleboxindia', label: 'Little Box India', host: 'littleboxindia.com', genders: ['women'], slots: ['top', 'bottom', 'dress', 'outerwear'], tier: 'emerging' },
  { id: 'bunaai', label: 'Bunaai', host: 'bunaai.com', genders: ['women'], slots: ['dress', 'top', 'bottom'], tier: 'emerging' },
  { id: 'saltyaccessories', label: 'Salty', host: 'salty.co.in', genders: ['women'], slots: ['accessory', 'bag'], tier: 'emerging' },
  { id: 'blissclub', label: 'BlissClub', host: 'blissclub.com', genders: ['women'], slots: ['top', 'bottom', 'outerwear'], tier: 'established', notes: 'Activewear' },
  { id: 'kicaactive', label: 'Kica Active', host: 'kicaactive.com', genders: ['women'], slots: ['top', 'bottom', 'outerwear'], tier: 'emerging', notes: 'Activewear' },
  { id: 'nykdbynykaa', label: 'Nykd by Nykaa', host: 'www.nykd.in', genders: ['women'], slots: ['innerwear', 'top'], tier: 'established' },

  // --- Men's & unisex fashion ---------------------------------------------
  { id: 'powerlook', label: 'Powerlook', host: 'powerlook.in', genders: ['men'], slots: ['top', 'bottom', 'outerwear'], tier: 'emerging' },
  { id: 'houseofrare', label: 'Rare Rabbit', host: 'thehouseofrare.com', genders: ['men', 'women'], slots: ['top', 'bottom', 'outerwear'], tier: 'established' },
  { id: 'urbanmonkey', label: 'Urban Monkey', host: 'urbanmonkey.com', genders: ['unisex', 'men', 'women'], slots: ['accessory', 'top', 'bag'], tier: 'established', notes: 'Streetwear' },
  { id: 'bonkerscorner', label: 'Bonkers Corner', host: 'bonkerscorner.com', genders: ['unisex', 'men', 'women'], slots: ['top', 'bottom', 'outerwear'], tier: 'emerging' },
  { id: 'damensden', label: 'Damensch', host: 'damensch.com', genders: ['men'], slots: ['innerwear', 'top', 'bottom'], tier: 'emerging' },

  // --- Lifestyle / bags / accessories --------------------------------------
  { id: 'nicobar', label: 'Nicobar', host: 'www.nicobar.com', genders: ['women', 'men'], slots: ['top', 'bottom', 'dress', 'outerwear', 'accessory'], tier: 'established' },
  { id: 'chumbak', label: 'Chumbak', host: 'chumbak.com', genders: ['unisex', 'women'], slots: ['accessory', 'bag'], tier: 'established' },
  { id: 'zouk', label: 'Zouk', host: 'zouk.co.in', genders: ['women'], slots: ['bag', 'accessory'], tier: 'emerging' },
  { id: 'mokobara', label: 'Mokobara', host: 'mokobara.com', genders: ['unisex'], slots: ['bag'], tier: 'established' },
  { id: 'nashermiles', label: 'Nasher Miles', host: 'nashermiles.com', genders: ['unisex'], slots: ['bag'], tier: 'emerging' },

  // --- Beauty & personal care ----------------------------------------------
  { id: 'sugarcosmetics', label: 'SUGAR Cosmetics', host: 'in.sugarcosmetics.com', genders: ['women', 'unisex'], slots: ['beauty'], tier: 'established' },
  { id: 'plumgoodness', label: 'Plum', host: 'plumgoodness.com', genders: ['unisex'], slots: ['beauty'], tier: 'established' },
  { id: 'dotandkey', label: 'Dot & Key', host: 'www.dotandkey.com', genders: ['unisex'], slots: ['beauty'], tier: 'established' },
  { id: 'mcaffeine', label: 'mCaffeine', host: 'www.mcaffeine.com', genders: ['unisex'], slots: ['beauty'], tier: 'established' },
  { id: 'minimalist', label: 'Minimalist', host: 'beminimalist.co', genders: ['unisex'], slots: ['beauty'], tier: 'established' },
  { id: 'pilgrim', label: 'Pilgrim', host: 'www.discoverpilgrim.com', genders: ['unisex'], slots: ['beauty'], tier: 'established' },
  { id: 'foxtale', label: 'Foxtale', host: 'foxtale.in', genders: ['unisex'], slots: ['beauty'], tier: 'emerging' },
  { id: 'earthrhythm', label: 'Earth Rhythm', host: 'earthrhythm.com', genders: ['unisex'], slots: ['beauty'], tier: 'emerging' },
  { id: 'arata', label: 'Arata', host: 'arata.in', genders: ['unisex'], slots: ['beauty'], tier: 'emerging' },
  { id: 'bombayshaving', label: 'Bombay Shaving Company', host: 'bombayshavingcompany.com', genders: ['men', 'unisex'], slots: ['beauty'], tier: 'established' },
  { id: 'wowscience', label: 'WOW Skin Science', host: 'www.buywow.in', genders: ['unisex'], slots: ['beauty'], tier: 'established' },
  { id: 'juicychemistry', label: 'Juicy Chemistry', host: 'juicychemistry.com', genders: ['unisex'], slots: ['beauty'], tier: 'emerging' },
  { id: 'deconstruct', label: 'Deconstruct', host: 'deconstructskincare.com', genders: ['unisex'], slots: ['beauty'], tier: 'emerging' },

  // --- Electronics ----------------------------------------------------------
  { id: 'boat', label: 'boAt', host: 'www.boat-lifestyle.com', genders: ['unisex'], slots: ['gadget'], tier: 'established' },
  { id: 'noise', label: 'Noise', host: 'www.gonoise.com', genders: ['unisex'], slots: ['gadget'], tier: 'established' },
  { id: 'mivi', label: 'Mivi', host: 'www.mivi.in', genders: ['unisex'], slots: ['gadget'], tier: 'emerging' },

  // --- Home ------------------------------------------------------------------
  { id: 'indusvalley', label: 'The Indus Valley', host: 'www.theindusvalley.in', genders: ['unisex'], slots: ['other'], tier: 'emerging' },
  { id: 'ellementry', label: 'Ellementry', host: 'ellementry.com', genders: ['unisex'], slots: ['other'], tier: 'emerging' },
];

/**
 * Merchants named in the product brief that Vibe deliberately does NOT scrape.
 * Surfaced in the UI and admin dashboard so the limitation is explicit rather
 * than hidden behind fabricated results.
 */
export const UNSUPPORTED_DIRECT_SOURCES: { label: string; reason: string }[] = [
  { label: 'The Souled Store', reason: 'Custom storefront — no public product feed. Reachable only via a licensed search API.' },
  { label: 'Bewakoof', reason: 'Custom storefront — no public product feed. Reachable only via a licensed search API.' },
  { label: 'Mamaearth', reason: 'Custom storefront — no public product feed. Reachable only via a licensed search API.' },
  { label: 'Myntra', reason: 'No public product API. Requires an affiliate feed or a licensed search API.' },
  { label: 'Nykaa / Nykaa Fashion', reason: 'No public product API. Requires an affiliate feed or a licensed search API.' },
  { label: 'Ajio', reason: 'No public product API. Requires an affiliate feed or a licensed search API.' },
  { label: 'Amazon.in', reason: 'Requires Product Advertising API credentials (approved associate account).' },
  { label: 'Flipkart', reason: 'Requires Flipkart Affiliate API credentials.' },
  { label: 'Tata CLiQ', reason: 'Requires affiliate network access.' },
];

export function brandsFor(opts: { slot?: OutfitSlot; gender?: Gender; limit?: number }): BrandEntry[] {
  const { slot, gender, limit = 12 } = opts;
  const scored = D2C_BRANDS.map((b) => {
    let score = 0;
    if (slot && b.slots.includes(slot)) score += 3;
    else if (slot) score -= 2;
    if (gender && (b.genders.includes(gender) || b.genders.includes('unisex'))) score += 2;
    else if (gender && gender !== 'unisex') score -= 3;
    if (b.tier === 'established') score += 1;
    return { b, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.b);
}

export function brandById(id: string): BrandEntry | undefined {
  return D2C_BRANDS.find((b) => b.id === id);
}

export function brandByHost(host: string): BrandEntry | undefined {
  const h = host.replace(/^www\./, '').toLowerCase();
  return D2C_BRANDS.find((b) => b.host.replace(/^www\./, '').toLowerCase() === h);
}
