// ---------------------------------------------------------------------------
// Vibe — canonical domain types.
// Everything that crosses a module boundary is defined here.
// ---------------------------------------------------------------------------

export type Availability = 'in_stock' | 'out_of_stock' | 'unknown';

export type Listing = 'ORGANIC' | 'SPONSORED';

/** How a product's data was obtained. Drives what we are allowed to claim. */
export type DataOrigin =
  | 'merchant_api' // structured feed straight from the merchant (authoritative)
  | 'affiliate_feed' // affiliate network product feed
  | 'search_api' // licensed search API surfacing a public product listing
  | 'demo'; // seeded local fixture — NEVER shown in live mode unlabelled

/** The single normalized shape every source must produce. */
export type Product = {
  id: string;
  source: string; // source id, e.g. "shopify_d2c"
  sourceLabel: string; // human label, e.g. "The Souled Store"
  sourceProductId?: string;

  title: string;
  brand?: string;

  images: string[];

  price: number;
  mrp?: number;
  discountPercent?: number;
  currency: string;

  productUrl: string;
  affiliateUrl?: string;

  category?: string;
  subcategory?: string;
  /** Canonical outfit slot this product can fill (top, bottom, outerwear...). */
  slot?: OutfitSlot;
  /** Id of the intent slot spec whose query surfaced this product. */
  foundForSpec?: string;
  /** The exact expanded query that surfaced it — useful for debugging/relevance. */
  foundForQuery?: string;

  colors?: string[];
  sizes?: string[];
  /** Sizes the merchant reports as currently purchasable. */
  sizesInStock?: string[];

  rating?: number;
  reviewCount?: number;

  availability?: Availability;

  shippingInfo?: string;
  returnPolicy?: string;
  /** e.g. "Ships in ~5 days" — only when the merchant actually published it. */
  deliveryEstimate?: string;

  description?: string;
  tags?: string[];

  lastCheckedAt: string; // ISO
  dataOrigin: DataOrigin;
  listing: Listing;
  /** Present only when `listing === 'SPONSORED'`. */
  sponsorId?: string;

  /** Populated by the ranking stage. */
  match?: MatchResult;
  trust?: TrustResult;
  /** Set when merged from several sources during dedupe. */
  alsoAvailableAt?: { sourceLabel: string; price: number; productUrl: string }[];
  /** The full duplicate listings, kept so buying options can be built from them. */
  alsoAvailableAtProducts?: Product[];
  /**
   * Every place this item can be bought, with the facts needed to choose:
   * price, delivery, returns, trust, and effective price after verified offers.
   */
  buyingOptions?: BuyingOption[];
  /** Offers Vibe has verified as applicable to this product. */
  appliedOffers?: import('./offers/types').AppliedOffer[];
};

/**
 * One place to buy a product. The heart of "where should I actually buy this?".
 * Every field is optional except price and link, because merchants publish
 * wildly different amounts of information and we render what exists rather than
 * filling gaps with plausible-sounding defaults.
 */
export type BuyingOption = {
  productId: string;
  sourceId: string;
  sourceLabel: string;
  productUrl: string;
  affiliateUrl?: string;

  price: number;
  mrp?: number;
  currency: string;

  /** Only when the merchant or listing published it. */
  deliveryEstimate?: string;
  returnPolicy?: string;
  availability?: Availability;

  trust: TrustResult;
  matchScore: number;

  /** Best verified offer at this merchant, if any. */
  bestOffer?: import('./offers/types').AppliedOffer;
  /** Eligible offers with no computable rupee value, e.g. free shipping. */
  otherOffers?: import('./offers/types').Offer[];

  /** price − verified discount. Equals price when no offer applies. */
  effectivePrice: number;
  /** False when an offer exists but its value cannot be confirmed. */
  effectivePriceConfirmed: boolean;

  dataOrigin: DataOrigin;
  lastCheckedAt: string;

  isBest?: boolean;
  bestReason?: string;
};

/** Result of comparing several distinct products side by side. */
export type ComparisonResult = {
  products: Product[];
  rows: { label: string; values: (string | null)[]; highlight?: number }[];
  winnerId: string | null;
  winnerReason: string | null;
};

export type OutfitSlot =
  | 'outerwear'
  | 'top'
  | 'bottom'
  | 'dress'
  | 'footwear'
  | 'accessory'
  | 'innerwear'
  | 'bag'
  | 'beauty'
  | 'gadget'
  | 'other';

// --- Intent ----------------------------------------------------------------

export type WeatherProfile = {
  cold?: boolean;
  cool?: boolean;
  hot?: boolean;
  humid?: boolean;
  rainPossible?: boolean;
  snowPossible?: boolean;
  layeringRequired?: boolean;
  /** Rough expected daytime range in °C, when known. */
  tempRangeC?: [number, number];
  note?: string;
};

export type Gender = 'women' | 'men' | 'unisex' | 'kids';

export type IntentSlotSpec = {
  /** Stable id, e.g. "outerwear-1". Products are tagged with the spec they were found for. */
  id: string;
  /** Human label shown in the UI, e.g. "Light jacket" or "Sunscreen". */
  label: string;
  slot: OutfitSlot;
  /** Search phrases for this slot, most specific first. */
  queries: string[];
  required: boolean;
  /** Share of the outfit budget this slot should typically consume. */
  budgetShare: number;
};

export type ShoppingIntent = {
  rawQuery: string;

  destination?: string;
  travelMonths?: string[];
  season?: string;
  weatherProfile?: WeatherProfile;

  occasion?: string;
  tripType?: string;

  gender?: Gender;
  ageRange?: string;

  style?: string[];
  size?: string;

  currency: string;
  budgetPerItem?: number;
  budgetPerOutfit?: number;
  budgetTotal?: number;

  /** How many outfits / products the user asked for. */
  itemCount?: number;

  category?: string; // human-readable, e.g. "Women's clothing"
  domain: IntentDomain;

  colors?: string[];
  avoidColors?: string[];
  brands?: string[];
  excludeBrands?: string[];
  constraints?: string[];

  /** outfits = compose multi-product looks; products = rank individual items. */
  mode: 'outfits' | 'products';
  slots: IntentSlotSpec[];

  keywords: string[];
  parsedBy: 'llm' | 'heuristic' | 'llm+heuristic';
  confidence: number; // 0..1
};

export type IntentDomain =
  | 'fashion'
  | 'beauty'
  | 'footwear'
  | 'accessories'
  | 'electronics'
  | 'gifting'
  | 'home'
  | 'general';

// --- Search --------------------------------------------------------------

export type ProductSearchQuery = {
  /** Free-text phrase for this particular slot/expansion. */
  text: string;
  slot?: OutfitSlot;
  gender?: Gender;
  maxPrice?: number;
  minPrice?: number;
  currency: string;
  size?: string;
  colors?: string[];
  brands?: string[];
  excludeBrands?: string[];
  domain: IntentDomain;
  limit: number;
};

export type SourceStatus = 'ok' | 'empty' | 'error' | 'not_configured' | 'timeout';

export type SourceOutcome = {
  sourceId: string;
  sourceLabel: string;
  status: SourceStatus;
  productCount: number;
  latencyMs: number;
  message?: string;
};

export interface ProductSource {
  readonly id: string;
  readonly label: string;
  /** Where this adapter's data comes from — surfaced in the UI. */
  readonly origin: DataOrigin;
  /** False when required credentials/config are missing. */
  isConfigured(): boolean;
  /** Why the source is unavailable, for honest UI messaging. */
  unavailableReason?(): string | undefined;
  search(query: ProductSearchQuery): Promise<Product[]>;
  getProduct?(url: string): Promise<Product | null>;
  getAvailability?(productId: string): Promise<Availability>;
}

// --- Search provider abstraction (web/shopping search APIs) ----------------

export type SearchFilters = {
  site?: string; // restrict to a domain
  country?: string; // e.g. "in"
  language?: string;
  maxPrice?: number;
  minPrice?: number;
  limit?: number;
};

export type SearchHit = {
  title: string;
  url: string;
  snippet?: string;
  imageUrl?: string;
  price?: number;
  currency?: string;
  originalPrice?: number;
  rating?: number;
  reviewCount?: number;
  seller?: string;
  availability?: string;
  raw?: unknown;
};

export interface SearchProvider {
  readonly id: string;
  isConfigured(): boolean;
  /** Shopping-oriented results where the provider supports it. */
  searchProducts(query: string, filters?: SearchFilters): Promise<SearchHit[]>;
  /** Generic web results — used as the last permitted fallback. */
  searchWeb?(query: string, filters?: SearchFilters): Promise<SearchHit[]>;
}

// --- Ranking ---------------------------------------------------------------

export type ScoreWeights = {
  intentMatch: number;
  budgetFit: number;
  styleMatch: number;
  occasionFit: number;
  weatherFit: number;
  userPreferences: number;
  productQuality: number;
  availability: number;
};

export type MatchResult = {
  /** 0..100 */
  score: number;
  components: Record<keyof ScoreWeights, number>; // each 0..1
  reasons: string[];
  /** Human sentence shown as "Why Vibe recommends this". */
  explanation: string;
  explanationSource: 'deterministic' | 'llm';
};

export type TrustResult = {
  /** 0..10, or null when we lack enough signal to say anything. */
  score: number | null;
  factors: { label: string; value: string; weight: number }[];
  /** Number of independent signals available. */
  signalCount: number;
};

// --- Outfits ---------------------------------------------------------------

export type Outfit = {
  id: string;
  name: string;
  items: Product[];
  total: number;
  currency: string;
  matchScore: number;
  explanation: string;
  withinBudget: boolean;
  budget?: number;
};

// --- User ------------------------------------------------------------------

export type StylePreference =
  | 'minimal'
  | 'trendy'
  | 'classic'
  | 'bold'
  | 'streetwear'
  | 'elegant'
  | 'sporty';

export type UserProfile = {
  userId: string;
  gender?: Gender;
  ageRange?: string;
  preferredCategories?: string[];
  typicalBudget?: number;
  styles?: StylePreference[];
  preferredBrands?: string[];
  avoidBrands?: string[];
  priceRange?: { min: number; max: number };
  sizes?: { top?: string; bottom?: string; shoe?: string };
  avoidColors?: string[];
  updatedAt: string;
};

export type WishlistEntry = {
  id: string;
  userId: string;
  product: Product;
  addedAt: string;
  notifyOnPriceDrop: boolean;
  priceWhenAdded: number;
};

export type PriceSnapshot = {
  productKey: string;
  price: number;
  currency: string;
  availability: Availability;
  checkedAt: string;
  source: string;
};

export type SearchHistoryEntry = {
  id: string;
  userId: string;
  query: string;
  intent: ShoppingIntent;
  resultCount: number;
  sources: SourceOutcome[];
  latencyMs: number;
  createdAt: string;
};

export type AnalyticsEvent = {
  id: string;
  type:
    | 'search_started'
    | 'intent_parsed'
    | 'products_retrieved'
    | 'product_viewed'
    | 'product_clicked'
    | 'wishlist_added'
    | 'search_refined'
    | 'source_clicked'
    | 'outfit_saved'
    | 'conversion'
    | 'offer_impression'
    | 'offer_code_copied'
    | 'offer_merchant_click'
    | 'offer_redeemed'
    | 'compare_opened'
    | 'buying_options_viewed';
  at: string;
  searchId?: string;
  payload: Record<string, string | number | boolean | null>;
};

// --- Streaming pipeline events --------------------------------------------

export type PipelineEvent =
  | { type: 'status'; stage: string; message: string; at: string }
  | { type: 'intent'; intent: ShoppingIntent }
  | { type: 'queries'; queries: string[] }
  | { type: 'source'; outcome: SourceOutcome }
  | { type: 'products'; products: Product[]; total: number }
  | { type: 'outfits'; outfits: Outfit[] }
  | { type: 'summary'; summary: SearchSummary }
  | { type: 'offer'; offer: import('./offers/types').Offer | null }
  | { type: 'notice'; level: 'info' | 'warn' | 'error'; message: string }
  | { type: 'done'; searchId: string; latencyMs: number };

export type SearchSummary = {
  searchId: string;
  headline: string;
  subline: string;
  totalProducts: number;
  sourcesQueried: number;
  sourcesSucceeded: number;
  mode: 'live' | 'demo';
  relaxationSuggestions?: string[];
  shortfall?: string;
};
