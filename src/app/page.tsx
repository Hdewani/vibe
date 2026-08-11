'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExampleChips, SearchBox } from '@/components/SearchBox';
import { Onboarding } from '@/components/Onboarding';
import { OutfitCard } from '@/components/OutfitCard';
import { ProductCard, ProductCardSkeleton } from '@/components/ProductCard';
import { ProductModal } from '@/components/ProductModal';
import { ConversationLog, NoticeList, RefineBar, ResultsHeader, ShortfallNotice, StreamStatus } from '@/components/ResultsChrome';
import { WishlistDrawer } from '@/components/WishlistDrawer';
import { CompareModal, CompareTray } from '@/components/Compare';
import { OfferBanner, OfferDrawer, OfferStrip, type DecoratedOffer } from '@/components/offers';
import {
  addWishlist,
  fetchContextualOffer,
  fetchOffers,
  fetchProfile,
  fetchWishlist,
  getUserId,
  postRefine,
  removeWishlist,
  streamSearch,
  trackEvent,
} from '@/lib/client/api';
import type { Outfit, PipelineEvent, Product, SearchSummary, ShoppingIntent, SourceOutcome, WishlistEntry } from '@/lib/types';

type Message = { role: 'user' | 'vibe'; text: string };

const TRENDING = [
  { label: 'Wedding Guest', query: 'Wedding guest outfit under ₹5,000' },
  { label: 'Switzerland Trip', query: "I'm going to Switzerland in September and October, 3 stylish outfits under ₹3,000 each" },
  { label: 'Date Night', query: 'Date night outfit under ₹3,000' },
  { label: 'Office Wardrobe', query: 'Minimal workwear wardrobe under ₹10,000' },
  { label: 'Oily Skin', query: 'Skincare routine for oily skin under ₹2,500' },
  { label: 'Gym Kit', query: 'Gym outfits under ₹3,000' },
];

export default function Home() {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [intent, setIntent] = useState<ShoppingIntent>();
  const [queries, setQueries] = useState<string[]>([]);
  const [outcomes, setOutcomes] = useState<SourceOutcome[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [summary, setSummary] = useState<SearchSummary>();
  const [notices, setNotices] = useState<{ level: string; message: string }[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [chips, setChips] = useState<string[]>([]);
  const [error, setError] = useState<string>();

  const [organicOnly, setOrganicOnly] = useState(false);
  const [onlyD2C, setOnlyD2C] = useState(false);

  const [selected, setSelected] = useState<Product | null>(null);
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const [compare, setCompare] = useState<Product[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const [homeOffer, setHomeOffer] = useState<DecoratedOffer | null>(null);
  const [resultsOffer, setResultsOffer] = useState<DecoratedOffer | null>(null);
  const [allOffers, setAllOffers] = useState<DecoratedOffer[]>([]);
  const [offersOpen, setOffersOpen] = useState(false);

  const abortRef = useRef<AbortController>();
  const started = Boolean(summary || busy || products.length);

  const reloadWishlist = useCallback(() => {
    void fetchWishlist().then(setWishlist);
  }, []);

  useEffect(() => {
    getUserId();
    reloadWishlist();
    void fetchOffers('homepage').then((r) => {
      setHomeOffer(r.featured);
      setAllOffers(r.available);
    });
    void fetchProfile().then((profile) => {
      if (!profile && typeof window !== 'undefined' && !window.localStorage.getItem('vibe.onboardingSkipped')) {
        setShowOnboarding(true);
      }
    });
  }, [reloadWishlist]);

  const wishlistIds = useMemo(() => new Set(wishlist.map((w) => w.product.id)), [wishlist]);
  const compareIds = useMemo(() => new Set(compare.map((p) => p.id)), [compare]);

  const runSearch = useCallback(
    async (q: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setQuery(q);
      setBusy(true);
      setError(undefined);
      setProducts([]);
      setOutfits([]);
      setSummary(undefined);
      setOutcomes([]);
      setNotices([]);
      setQueries([]);
      setResultsOffer(null);
      setStatus('Understanding what you are looking for…');
      setMessages((m) => [...m, { role: 'user', text: q }]);

      try {
        await streamSearch({ query: q, organicOnly, onlySources: onlyD2C ? ['shopify_d2c'] : undefined }, (event: PipelineEvent) => {
          switch (event.type) {
            case 'status':
              setStatus(event.message);
              break;
            case 'intent':
              setIntent(event.intent);
              break;
            case 'queries':
              setQueries(event.queries);
              break;
            case 'source':
              setOutcomes((prev) => [...prev.filter((o) => o.sourceId !== event.outcome.sourceId), event.outcome]);
              break;
            case 'products':
              setProducts(event.products);
              break;
            case 'outfits':
              setOutfits(event.outfits);
              break;
            case 'offer':
              setResultsOffer(event.offer as DecoratedOffer | null);
              break;
            case 'summary':
              setSummary(event.summary);
              setMessages((m) => [
                ...m,
                {
                  role: 'vibe',
                  text:
                    event.summary.shortfall ??
                    `I found ${event.summary.totalProducts} relevant products across ${event.summary.sourcesSucceeded} sources. Want them warmer, more stylish, or cheaper?`,
                },
              ]);
              break;
            case 'notice':
              setNotices((prev) => [...prev, { level: event.level, message: event.message }]);
              break;
            case 'done':
              setStatus(`Search finished in ${(event.latencyMs / 1000).toFixed(1)}s`);
              break;
          }
        }, controller.signal);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [organicOnly, onlyD2C],
  );

  // Once intent is known, re-pick the promotion so it actually fits the search.
  useEffect(() => {
    if (!intent) return;
    void fetchContextualOffer(intent, 'results').then((o) => {
      if (o) setResultsOffer(o as DecoratedOffer);
    });
  }, [intent]);

  const refine = useCallback(
    async (message: string) => {
      if (!intent) return;
      setBusy(true);
      setError(undefined);
      setMessages((m) => [...m, { role: 'user', text: message }]);
      setStatus('Adjusting your results…');
      try {
        const res = await postRefine({ message, intent, products, organicOnly, onlyD2C });
        setIntent(res.intent);
        setProducts(res.products ?? []);
        setOutfits(res.outfits ?? []);
        if (res.summary) setSummary(res.summary);
        else setSummary((s) => (s ? { ...s, totalProducts: (res.products ?? []).length } : s));
        setChips(res.chips ?? []);
        setMessages((m) => [...m, { role: 'vibe', text: res.acknowledgement }]);
        setStatus(res.researched ? 'Searched again with your update' : 'Re-ranked instantly — no new search needed');
        trackEvent('search_refined', {}, summary?.searchId);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [intent, products, organicOnly, onlyD2C, summary?.searchId],
  );

  const toggleWishlist = useCallback(
    async (product: Product) => {
      if (wishlistIds.has(product.id)) await removeWishlist(product.id);
      else {
        await addWishlist(product, true);
        trackEvent('wishlist_added', { source: product.source, brand: product.brand, price: product.price }, summary?.searchId);
      }
      reloadWishlist();
    },
    [wishlistIds, reloadWishlist, summary?.searchId],
  );

  const toggleCompare = useCallback((product: Product) => {
    setCompare((prev) => {
      if (prev.some((p) => p.id === product.id)) return prev.filter((p) => p.id !== product.id);
      if (prev.length >= 4) return prev;
      return [...prev, product];
    });
  }, []);

  const visibleProducts = useMemo(() => {
    let list = products;
    if (organicOnly) list = list.filter((p) => p.listing !== 'SPONSORED');
    if (onlyD2C) list = list.filter((p) => p.source === 'shopify_d2c');
    return list;
  }, [products, organicOnly, onlyD2C]);

  const activeChips = chips.length ? chips : defaultChips(intent);

  return (
    <div className="min-h-screen">
      <TopBar
        wishlistCount={wishlist.length}
        offerCount={allOffers.length}
        onOpenWishlist={() => setWishlistOpen(true)}
        onOpenOffers={() => setOffersOpen(true)}
        onHome={() => window.location.reload()}
        showHome={started}
      />

      <main className={`relative mx-auto w-full max-w-6xl px-4 sm:px-6 ${started ? 'pb-32 pt-6' : 'pb-32 pt-10 sm:pt-16'}`}>
        {!started ? (
          <>
            <div className="pointer-events-none absolute inset-x-0 -top-24 h-[560px] bg-hero-wash" aria-hidden />

            <section className="relative mx-auto max-w-2xl text-center">
              <p className="vibe-label animate-fade-in">Shop by intent. Not by platform.</p>
              <h1 className="mt-5 font-display text-hero text-ink animate-fade-up">What&rsquo;s your vibe?</h1>
              <p className="mx-auto mt-5 max-w-lg text-[16.5px] leading-relaxed text-ink-mute animate-fade-up sm:text-[17.5px]">
                Tell us what you&rsquo;re looking for. We&rsquo;ll find it across the internet, compare where to buy it,
                and get you the best legitimate price.
              </p>

              <div className="mt-9 animate-fade-up">
                <SearchBox onSubmit={runSearch} busy={busy} />
              </div>

              <div className="mt-8 animate-fade-up">
                <ExampleChips onPick={runSearch} />
              </div>
            </section>

            {homeOffer ? (
              <section className="mx-auto mt-12 max-w-3xl">
                <OfferBanner
                  offer={homeOffer}
                  onShop={() => document.querySelector<HTMLTextAreaElement>('textarea')?.focus()}
                />
              </section>
            ) : null}

            <section className="mx-auto mt-12 max-w-3xl text-center">
              <p className="vibe-label mb-4">Trending vibes</p>
              <div className="flex flex-wrap justify-center gap-2">
                {TRENDING.map((t) => (
                  <button key={t.label} type="button" onClick={() => runSearch(t.query)} className="vibe-chip">
                    {t.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="mx-auto mt-16 max-w-4xl">
              <div className="vibe-rule mb-10" />
              <div className="grid gap-8 text-center sm:grid-cols-3">
                {[
                  { title: 'Find', body: 'Vibe searches real Indian merchants — never a made-up catalogue.' },
                  { title: 'Compare', body: 'Not just products. Where to buy them, with delivery, returns and trust.' },
                  { title: 'Decide', body: 'One clear recommendation, the reasoning behind it, and the best verified price.' },
                ].map((f) => (
                  <div key={f.title}>
                    <h3 className="font-display text-[21px] text-ink">{f.title}</h3>
                    <p className="mt-2 text-[13.5px] leading-relaxed text-ink-mute">{f.body}</p>
                  </div>
                ))}
              </div>
            </section>

            <p className="mx-auto mt-14 max-w-md text-center text-[12.5px] leading-relaxed text-ink-faint">
              Vibe never sells anything itself, and never invents a product, price, stock level or offer.
            </p>
          </>
        ) : (
          <div className="space-y-7">
            <SearchBox onSubmit={runSearch} busy={busy} compact initialValue={query} />

            <StreamStatus message={status} outcomes={outcomes} queries={queries} busy={busy} />

            {error ? (
              <div className="vibe-card border-red-200 bg-red-50/60 p-5 text-[14px] text-ink">
                {error} — you can try again, or simplify the request.
              </div>
            ) : null}

            {summary ? (
              <ResultsHeader
                summary={{ ...summary, totalProducts: visibleProducts.length }}
                intent={intent}
                organicOnly={organicOnly}
                onToggleOrganic={setOrganicOnly}
                onlyD2C={onlyD2C}
                onToggleD2C={setOnlyD2C}
              />
            ) : null}

            {resultsOffer && summary ? <OfferStrip offer={resultsOffer} source="results" /> : null}

            {summary ? <ShortfallNotice summary={summary} onRelax={refine} /> : null}

            {outfits.length ? (
              <section className="space-y-5">
                <h2 className="font-display text-title text-ink">Complete looks</h2>
                {outfits.map((outfit, i) => (
                  <OutfitCard
                    key={outfit.id}
                    outfit={outfit}
                    index={i}
                    onOpenProduct={setSelected}
                    onSave={(o) => {
                      o.items.forEach((item) => void addWishlist(item, true));
                      trackEvent('outfit_saved', { price: o.total }, summary?.searchId);
                      setTimeout(reloadWishlist, 300);
                    }}
                    saved={outfit.items.every((item) => wishlistIds.has(item.id))}
                  />
                ))}
              </section>
            ) : null}

            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 className="font-display text-title text-ink">Best matches</h2>
                {visibleProducts.length ? (
                  <p className="text-[13px] text-ink-mute">
                    {visibleProducts.length} products, ranked by Vibe Match · tick the compare icon on any card
                  </p>
                ) : null}
              </div>

              {busy && !visibleProducts.length ? (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <ProductCardSkeleton key={i} />
                  ))}
                </div>
              ) : visibleProducts.length ? (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onOpen={setSelected}
                      onWishlist={toggleWishlist}
                      wishlisted={wishlistIds.has(product.id)}
                      onCompare={toggleCompare}
                      comparing={compareIds.has(product.id)}
                    />
                  ))}
                </div>
              ) : !busy ? (
                <p className="vibe-card p-6 text-[14px] leading-relaxed text-ink-soft">
                  No products matched every requirement. Try relaxing one constraint — the suggestions above are a good
                  starting point.
                </p>
              ) : null}
            </section>

            {intent ? <RefineBar chips={activeChips} onRefine={refine} busy={busy} /> : null}
            <ConversationLog messages={messages} />
            <NoticeList notices={notices} />
          </div>
        )}
      </main>

      <ProductModal
        product={selected}
        onClose={() => setSelected(null)}
        onWishlist={toggleWishlist}
        wishlisted={selected ? wishlistIds.has(selected.id) : false}
        searchId={summary?.searchId}
      />

      <WishlistDrawer
        open={wishlistOpen}
        entries={wishlist}
        onClose={() => setWishlistOpen(false)}
        onRemove={async (id) => {
          await removeWishlist(id);
          reloadWishlist();
        }}
        onOpenProduct={(p) => {
          setWishlistOpen(false);
          setSelected(p);
        }}
        onReload={reloadWishlist}
      />

      <OfferDrawer open={offersOpen} offers={allOffers} onClose={() => setOffersOpen(false)} />

      {!compareOpen ? (
        <CompareTray
          products={compare}
          onRemove={(id) => setCompare((prev) => prev.filter((p) => p.id !== id))}
          onClear={() => setCompare([])}
          onOpen={() => setCompareOpen(true)}
        />
      ) : null}

      {compareOpen ? (
        <CompareModal
          products={compare}
          onClose={() => setCompareOpen(false)}
          onOpenProduct={(p) => {
            setCompareOpen(false);
            setSelected(p);
          }}
        />
      ) : null}

      {showOnboarding ? (
        <Onboarding
          onDone={() => setShowOnboarding(false)}
          onSkip={() => {
            try {
              window.localStorage.setItem('vibe.onboardingSkipped', '1');
            } catch {
              /* ignore */
            }
            setShowOnboarding(false);
          }}
        />
      ) : null}
    </div>
  );
}

function defaultChips(intent?: ShoppingIntent): string[] {
  if (!intent) return [];
  const chips = ['Make it warmer', 'Make it more stylish', 'Show cheaper options', 'Avoid black', 'Only D2C brands'];
  const budget = intent.budgetPerOutfit ?? intent.budgetPerItem;
  if (budget && budget > 800) chips.push(`Under ₹${Math.round((budget * 0.8) / 100) * 100}`);
  return chips;
}

function TopBar({
  wishlistCount,
  offerCount,
  onOpenWishlist,
  onOpenOffers,
  onHome,
  showHome,
}: {
  wishlistCount: number;
  offerCount: number;
  onOpenWishlist: () => void;
  onOpenOffers: () => void;
  onHome: () => void;
  showHome: boolean;
}) {
  return (
    <div className="sticky top-0 z-30 border-b border-paper-line/70 bg-paper-warm/80 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <button type="button" onClick={showHome ? onHome : undefined} className="flex items-baseline gap-2.5">
          <span className="font-display text-[22px] tracking-tight text-ink">Vibe</span>
          <span className="hidden text-[11.5px] text-ink-faint sm:inline">Shop by intent</span>
        </button>
        <div className="flex items-center gap-1">
          {offerCount ? (
            <button
              type="button"
              onClick={onOpenOffers}
              className="flex items-center gap-1.5 rounded-pill px-3 py-2 text-[13px] text-gold-deep transition-colors hover:bg-gold-soft"
            >
              🎁 Offers
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1.5 text-[11px] font-semibold text-paper">
                {offerCount}
              </span>
            </button>
          ) : null}
          <a href="/admin" className="rounded-pill px-3 py-2 text-[13px] text-ink-mute transition-colors hover:bg-paper-sink hover:text-ink">
            Admin
          </a>
          <button
            type="button"
            onClick={onOpenWishlist}
            className="flex items-center gap-2 rounded-pill px-3 py-2 text-[13px] text-ink-soft transition-colors hover:bg-paper-sink hover:text-ink"
          >
            Saved
            {wishlistCount ? (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1.5 text-[11px] font-semibold text-paper">
                {wishlistCount}
              </span>
            ) : null}
          </button>
        </div>
      </div>
    </div>
  );
}
