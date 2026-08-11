# Vibe

**Shop by Intent. Not by Platform.**

An AI shopping copilot for India. You describe the situation — *"I'm going to Switzerland
in September and October, I need 3 stylish outfits under ₹3,000 each, I'm a woman, size M"* —
and Vibe converts that into structured shopping requirements, searches real Indian commerce
sources in parallel, normalises and deduplicates the results, ranks them with a deterministic
8-factor score, and composes complete looks that respect your budget.

Vibe never sells anything. Every purchase happens on the merchant's own site.

---

## Quick start

```bash
npm install
cp .env.example .env.local     # optional — see below
npm run dev                    # http://localhost:3000
```

**Vibe returns real products with an empty `.env.local`.** No API keys are required to get
live results, because the default source reads Indian D2C brands' own public Shopify
storefront endpoints.

```bash
npm run check:sources   # probe every storefront and search provider, live
npm run e2e:live        # full end-to-end run against real sources, with assertions
npm test                # 120 unit/integration tests (network stubbed)
npm run typecheck       # tsc --noEmit
npm run build           # production build
```

---

## What is actually live, and what is not

This section is the honest answer to "which sources really work". It is enforced in code:
a source that cannot supply data reports `not_configured` and contributes **zero** products.
Vibe never substitutes fabricated data for a missing source.

### Live with zero configuration

| Source | Mechanism | Data quality |
| --- | --- | --- |
| **Indian D2C brands** (`shopify_d2c`) | Shopify's public, documented storefront endpoints — `/products.json` (product feed) and `/search/suggest.json` (the store's own predictive search) | Full: current price, compare-at price, **per-size live stock**, merchant imagery, colours, variants, product URL |

37 brands are registered in `src/lib/sources/catalog.ts` across fashion, beauty, bags and
electronics. These are first-party merchant endpoints intended for storefront clients; Vibe
requests them politely with bounded concurrency, a 30-minute cache and an identifying
user-agent. It does not crawl HTML, bypass authentication, or ignore robots directives.

Verified live while building (via the Shopify product feed, returning real INR prices,
sizes and stock): **Freakins, Little Box India, Bonkers Corner, The Label Life,
SUGAR Cosmetics**. Run `npm run check:sources` to probe all 37 from your machine — brands
that stop responding are reported as degraded in the admin dashboard rather than silently
replaced.

### Live once a search provider key is set

| Source | Why a key is needed |
| --- | --- |
| Myntra, Nykaa, Nykaa Fashion, Ajio, Amazon.in, Tata CLiQ, Flipkart, The Souled Store, Bewakoof | None of these expose a public product API. Vibe reads their **public search-result listings** through a licensed search API you configure — it does not scrape them. |

```env
SEARCH_PROVIDER=serper        # serper | serpapi | tavily | exa
SEARCH_API_KEY=your-key
```

`serper` is the best default: it returns Google Shopping results for India (`gl=in`) with
price, seller and rating. `serpapi` is equivalent. `tavily` and `exa` are general web search
with no shopping vertical — they only yield a product when a price is actually readable in
the result text, otherwise the hit is discarded.

Constraints that hold for every marketplace result:
- **No readable price → the product is dropped.** A price is never inferred.
- **`availability: 'unknown'`.** A search index cannot confirm live stock, so the UI shows
  *"Availability may have changed"* rather than claiming the item is in stock.

### Not live, and why

| Merchant | Blocker | Path to enable |
| --- | --- | --- |
| Amazon.in (rich data) | Product Advertising API needs an approved Associates account | Add a `ProductSource` implementation using PA-API |
| Flipkart | Affiliate API credentials required | Implement the Flipkart affiliate feed adapter |
| Tata CLiQ | Affiliate network access required | Implement the network's feed adapter |
| Myntra / Nykaa / Ajio (rich data) | No public API; affiliate feeds are gated | Register for their affiliate programmes and add feed adapters |

### Optional: LLM

```env
OPENAI_API_KEY=...        # or ANTHROPIC_API_KEY
```

Without a key, Vibe is **fully functional**. The intent parser is deterministic and
rule-based (it is what the test suite asserts against), and explanations are generated from
the same deterministic scoring signals. With a key, the LLM (a) refines the structured intent
and generalises query expansion to categories the rule table does not cover, and (b) rewrites
the explanation sentence more naturally. **The LLM never produces a score** — ranking stays
deterministic, reproducible and testable.

---

## Architecture

```
USER QUERY
    ↓
Intent Parser              deterministic rules → optional LLM refinement
    ↓
Structured Shopping Intent destination, weather, occasion, gender, size, budget,
    ↓                      style, colours, brands, item count, slots
Query Expansion            slot-aware phrases: "women lightweight puffer jacket"
    ↓
Parallel Product Search    every source × every query, bounded concurrency,
    ↓                      per-source timeout, per-brand cache
Product Normalization      one Product schema for every source
    ↓
Deduplication              cross-source merge, best option wins, "also available at"
    ↓
Filtering                  hard user constraints (colour, brand, size, price)
    ↓
AI Ranking                 8-factor weighted Vibe Match score
    ↓
Outfit Composition         budget-constrained assembly of complete looks
    ↓
Explanation Generation     deterministic reasons → optional LLM rewrite
    ↓
Streamed Results UI        NDJSON, results appear as sources respond
```

### Source adapter system

```
ProductSource (interface)
 ├── ShopifyD2CSource      live, keyless, merchant-fed
 ├── MarketplaceSource     × 9, via the configured SearchProvider
 └── DemoSource            seeded fixtures, VIBE_MODE=demo only
```

```ts
interface ProductSource {
  readonly id: string;
  readonly origin: DataOrigin;        // merchant_api | affiliate_feed | search_api | demo
  isConfigured(): boolean;
  unavailableReason?(): string | undefined;
  search(query: ProductSearchQuery): Promise<Product[]>;
  getProduct?(url: string): Promise<Product | null>;
  getAvailability?(productId: string): Promise<Availability>;
}
```

Add a source by implementing the interface and registering it in
`src/lib/sources/registry.ts`. Nothing else in the pipeline changes.

### Search provider abstraction

```ts
interface SearchProvider {
  readonly id: string;
  isConfigured(): boolean;
  searchProducts(query: string, filters?: SearchFilters): Promise<SearchHit[]>;
  searchWeb?(query: string, filters?: SearchFilters): Promise<SearchHit[]>;
}
```

Fallback chain per marketplace: **shopping results → generic web results → no result.**
A failure in one source never affects another — sources run concurrently, each with its own
timeout, and outcomes are reported individually.

### Vibe Match score

| Factor | Weight | How it is computed |
| --- | --- | --- |
| Intent match | 30% | Token overlap between the request/slot query and the product text, plus category agreement; heavy penalty for the wrong gender |
| Budget fit | 20% | Piecewise against the slot's share of the budget; zero above 135% of the ceiling; sweet spot 45–95% |
| Style match | 15% | Style-synonym lexicon + colour agreement |
| Occasion fit | 10% | Occasion vocabulary with garment proxies (e.g. "tailored" for work) |
| Weather fit | 10% | Garment warmth lexicon vs the destination's inferred climate; bonuses for water resistance and layering |
| User preferences | 5% | Saved profile: brands, price range, sizes, categories |
| Product quality | 5% | Rating × review volume, or data completeness when no rating is published |
| Availability | 5% | Confirmed in stock > unknown > out of stock |

Weights live in `src/lib/config.ts` and are overridable per request — a refinement like
*"make it warmer"* re-normalises them and re-ranks instantly, with no new network calls.

---

## Where should I actually buy this?

Deduplication finds the same item at several merchants; the buy-comparison turns that
into a decision.

| Store | Price | Offer | You pay | Delivery | Returns | Trust | Vibe |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 🏆 Brand site | ₹2,299 | −₹300 `YOURVIBE` | **₹1,999** | Ships in ~5 days | 7-day returns | 8.4 | 88% |
| Myntra | ₹2,199 | — | ₹2,199 | Not published | Not published | 9.1 | 92% |

Vibe then explains the pick: *"Listed at ₹2,299, but the verified YOURVIBE promotion brings
it to ₹1,999, stock confirmed by the merchant, returns: 7-day returns."*

Delivery and returns come from real merchant data where it exists — many Shopify stores
publish it in product tags (`__delivery-in:5`, `returnable:yes`), which `src/lib/sources/shopify.ts`
parses. Where a merchant publishes nothing, the cell reads **"Not published"**. A table full
of confident-looking guesses would be worse than no table.

The best option is not simply the cheapest: an out-of-stock listing is never recommended, and
a marginally cheaper low-trust source loses to a reliable one.

## Offers & promotions

A full promotion system that helps shoppers get a better price without turning Vibe into a
coupon site. The hierarchy is enforced in the pipeline order itself:
**Intent → Products → Compare → Decision → Offer.** Offer resolution runs *after* ranking and
cannot touch `match.score`.

**Supported types:** flat discount, percentage, first-order, minimum-order, category, brand,
free shipping, bank/card offer.

**The eligibility engine** (`src/lib/offers/eligibility.ts`) checks each rule separately and
returns a specific reason on failure — active state, validity window, audience, per-user
limit, merchant, brand, category, product, exclusions, minimum order. A coupon is never
blanket-applied.

**Surfaces:** homepage banner, results strip, product-card badge, product modal, buy-comparison
row, wishlist ("you can save ₹300 with YOURVIBE"), compare table, offers drawer.

**Personalisation** picks one offer per surface from user state and parsed intent — a new
shopper sees the welcome offer, a beauty search surfaces the beauty campaign, and an
irrelevant coupon shows nothing at all.

**Admin** (`/admin`) creates, edits, activates and deactivates campaigns: code, discount,
caps, minimum order, merchants, brands, categories, dates, terms, landing URL, audience,
sponsored flag. Funnel metrics per campaign: impressions, code copies, merchant clicks.

Honesty rules specific to offers:

- **Disclosure is mandatory.** Every offer declares `provider` — Vibe, merchant, bank or
  affiliate — and the UI labels it. A merchant discount is never shown as Vibe-funded.
- **No fake fields.** Missing minimum order or expiry renders nothing, never "no minimum".
- **No fake urgency.** "Ends tomorrow" appears only when a real expiry is within 48 hours.
  There are no countdown timers.
- **Offers are not stacked.** Real coupons rarely combine, so Vibe applies the single best one.
- **Unverified merchant coupons are inactive by default.** `EXAMPLE_UNVERIFIED_OFFERS` ships
  switched off, because Vibe has no merchant agreements in this MVP. Vibe will not claim
  "use YOURVIBE at Myntra" until an operator configures and verifies it.
- **Incomputable values stay incomputable.** Free shipping and uncapped bank offers produce
  no rupee figure; the effective price is marked "approx." rather than invented.
- **Redemptions are only counted when confirmed** by an integration. Otherwise the dashboard
  says "not tracked".
- **Sponsored offers are labelled** and cannot lift a product's ranking.

## Compare

Select up to four products from the results grid; a tray docks at the bottom. The comparison
grid covers listed price, offer, effective price, Vibe Match, trust, delivery, returns,
availability and sizes in stock, then names a **Vibe Pick** — highest match, with effective
price breaking near-ties — and explains the choice. Sponsorship is not an input.

## Honesty rules, enforced in code

These are not guidelines; they are properties the test suite asserts.

1. **Never invent product data.** No fabricated names, prices, ratings, reviews, stock,
   discounts, URLs, brands or images anywhere in the codebase.
2. **No price → no product.** `hitToProduct` returns `null` when a provider gives no
   readable price. (`tests/normalize.test.ts`)
3. **Stock is only claimed when the merchant said so.** Search-index results are always
   `availability: 'unknown'` and render as *"Availability may have changed"*.
4. **Trust scores are never manufactured.** Fewer than three independent signals →
   `score: null` → the UI shows *"Trust data unavailable"*. (`tests/ranking.test.ts`)
5. **Price history is only shown when it exists.** Snapshots are recorded on every search;
   insights appear only with two or more real data points.
6. **Sponsorship never buys ranking.** Sponsored items are labelled, capped at two, inserted
   at fixed positions *after* the organic ranking is final, and their explanation comes from
   the same deterministic scorer. "Organic only" is a pure removal — a test asserts the
   organic order is byte-identical with and without sponsored items.
7. **Demo data is quarantined.** It only exists under `VIBE_MODE=demo`, carries
   `dataOrigin: 'demo'`, points at `example.invalid`, and the UI badges it *"Demo data"*.
   It is never mixed into live results.
8. **Empty results are stated plainly.** No padding — the UI says how many close matches
   were found and offers concrete relaxations.

---

## Conversational refinement

Follow-ups are parsed into an intent patch plus a ranking-weight patch:

| You say | What happens |
| --- | --- |
| "Make it warmer" | `weatherFit` weight up, `cold`/`layering` set — **instant re-rank, no new search** |
| "More stylish" | `styleMatch` weight up, trendy/elegant added |
| "I don't like black" | Products only available in black are removed |
| "Under ₹2,500" | Budget updated, results re-filtered and re-ranked |
| "Only D2C brands" | Restricted to `shopify_d2c` |
| "Show cheaper options" | Budget tightened 25%, `budgetFit` weight up |
| Anything unrecognised | Falls back to a fresh search |

---

## Project layout

```
src/
  app/
    page.tsx                    home + streaming results (client)
    admin/page.tsx              internal dashboard
    api/search/route.ts         NDJSON streaming pipeline
    api/refine/route.ts         conversational refinement
    api/wishlist|profile|sources|track|admin/stats
  components/                   SearchBox, ProductCard, OutfitCard, ProductModal,
                                BuyingOptions, Compare, offers, AdminOffers,
                                ResultsChrome, Onboarding, WishlistDrawer, atoms
  lib/
    intent/                     lexicon, heuristic parser, slot planner, LLM refinement
    sources/                    catalog, shopify, marketplace, demo, registry
    search/providers/           serper, serpapi, tavily, exa
    normalize/                  classify, dedupe
    rank/                       score, trust, sponsored
    offers/                     types, catalog, eligibility engine, personalisation
    buying.ts                   buy-comparison + multi-product comparison
    outfit/compose.ts           budget-constrained look assembly
    pipeline.ts                 the orchestrator
    store/                      JSON persistence (Prisma-shaped interface)
prisma/schema.prisma            production PostgreSQL schema
scripts/check-sources.ts        live source health probe
scripts/live-e2e.ts             live acceptance-criteria run
tests/                          120 tests
```

---

## Data & persistence

Ships with a JSON-file store in `.data/` (gitignored) so it runs with no infrastructure:
profiles, wishlist, search history, price snapshots, analytics events.

`prisma/schema.prisma` is the production target and models everything the brief calls for:
`User`, `UserProfile`, `Search`, `SearchIntent`, `Product`, `ProductSource`,
`ProductSnapshot`, `Brand`, `Wishlist`, `PriceHistory`, `Recommendation`, `ClickEvent`,
`PurchaseEvent`, `SponsoredListing`. Set `DATABASE_URL`, run `npx prisma migrate dev`, and
reimplement `src/lib/store` against the generated client — every call site already goes
through that single interface.

Caching is in-process LRU+TTL by default; set `REDIS_URL` and the same interface is backed
by Redis with no call-site changes.

---

## Security & privacy

- API keys are read only in server modules; nothing under `src/lib/client` or in a component
  touches an upstream credential.
- Rate limiting per IP on every mutating route (`RATE_LIMIT_PER_MINUTE`, default 30).
- All input is validated, length-capped and stripped of control characters.
- The user id is a random, device-local anonymous string. Vibe never asks for a name, email
  or address. Analytics record product/behaviour fields only, from a whitelist.
- Structured server logs redact anything key/token/secret-shaped.
- Merchant links carry `rel="noopener noreferrer nofollow sponsored"`.

## Legal & compliance

- Only first-party merchant JSON endpoints and licensed search APIs are used. No scraping of
  protected pages, no robots.txt violations, no authentication bypass, no rate-limit evasion.
- Every result names its merchant; Vibe never presents itself as the seller.
- Sponsored placements are visibly labelled and cannot outrank organic results.
- Affiliate links are disclosed in the product modal when a tag is configured.
- Merchant descriptions are excerpted (≤300 characters), never reproduced in full.
- Merchant imagery is hot-linked from the merchant's own CDN, never re-hosted or modified.

---

## Known limitations

- **Marketplace coverage depends on your search-provider key.** Without one, Vibe searches
  D2C storefronts only. It says so in the UI rather than hiding it.
- **Marketplace stock is never live** — only D2C sources report per-size availability.
- **Ratings are sparse.** Shopify's product feed does not expose review data, so most D2C
  products show *"Not published by this source"* instead of a made-up rating.
- **Auth is not wired.** `GOOGLE_CLIENT_ID`/`SECRET` placeholders exist; the MVP uses an
  anonymous device id, which is enough for profiles, wishlist and history.
- **Price alerts are pull-based.** "Check for price drops now" re-queries live prices;
  scheduled background jobs and email/push delivery are not built.
- **SEO landing pages** (`/shopping/women`, `/occasion/diwali`, …) are not built — the brief
  ranks the conversational experience first, and it is.
