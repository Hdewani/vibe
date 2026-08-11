// ---------------------------------------------------------------------------
// Offers & promotions — domain model.
//
// Honesty rules baked into the types:
//   • `provider` is mandatory, so the UI can never present a merchant or bank
//     discount as a Vibe-funded one.
//   • Every optional field is genuinely optional — a missing minimum order or
//     expiry renders as nothing, never as invented copy.
//   • `sponsored` is separate from ranking. It labels the offer; it cannot
//     move a product's Vibe Match score.
// ---------------------------------------------------------------------------

export type OfferKind =
  | 'flat_discount'
  | 'percentage_discount'
  | 'first_order'
  | 'minimum_order'
  | 'category'
  | 'brand'
  | 'free_shipping'
  | 'bank_offer';

/** Who is funding the promotion. Drives the disclosure label in the UI. */
export type OfferProvider = 'vibe' | 'merchant' | 'bank' | 'affiliate';

export type OfferAudience = 'all' | 'new_users' | 'returning_users';

export type Offer = {
  id: string;
  title: string;
  description?: string;
  code?: string;
  kind: OfferKind;
  provider: OfferProvider;

  /** ₹ for flat/first-order/minimum-order, % for percentage offers. */
  discountValue?: number;
  /** Ceiling for percentage offers, e.g. "20% off up to ₹500". */
  maxDiscount?: number;
  minimumOrderValue?: number;

  /** Source ids this offer applies to, e.g. ["shopify_d2c", "myntra"]. */
  merchantIds?: string[];
  /** Brand names (case-insensitive substring match). */
  brandIds?: string[];
  applicableCategories?: string[];
  applicableProducts?: string[];
  /** Explicit exclusions win over every inclusion rule. */
  excludedBrands?: string[];
  excludedCategories?: string[];

  audience?: OfferAudience;
  /** How many times a single user may redeem. Undefined = unlimited. */
  perUserLimit?: number;

  startAt?: string;
  expiresAt?: string;
  terms?: string;
  landingUrl?: string;

  campaign?: string;
  sponsored?: boolean;
  isActive: boolean;

  createdAt?: string;
  updatedAt?: string;
};

export type OfferEligibility = {
  eligible: boolean;
  /** Why not — surfaced in the admin dashboard, never as user-facing spam. */
  reason?: string;
  /** Absolute ₹ saving. Only present when it can actually be computed. */
  effectiveDiscount?: number;
};

/** An offer resolved against a specific price, ready to render. */
export type AppliedOffer = {
  offer: Offer;
  eligibility: OfferEligibility;
  /** Price after the discount. Equals the input price when not eligible. */
  effectivePrice: number;
};

/** State needed to evaluate user-scoped rules such as first-order offers. */
export type UserOfferState = {
  userId: string;
  isNewUser: boolean;
  firstOrderOfferRedeemed: boolean;
  firstOrderOfferRedeemedAt?: string;
  redemptions: Record<string, number>;
};

export type OfferContext = {
  user: UserOfferState;
  /** Present when evaluating against a specific product. */
  price?: number;
  source?: string;
  brand?: string;
  category?: string;
  productId?: string;
  /** Shopping domain from the parsed intent, e.g. "beauty". */
  domain?: string;
};

export type CampaignMetrics = {
  campaign: string;
  code?: string;
  impressions: number;
  codeCopies: number;
  merchantClicks: number;
  /** Only non-null when an integration actually reports redemptions. */
  redemptions: number | null;
  conversionRate: number | null;
};
