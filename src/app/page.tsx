'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExampleChips, SearchBox } from '@/components/SearchBox';
import { Onboarding } from '@/components/Onboarding';
import { OutfitCard } from '@/components/OutfitCard';
import { ProductCard, ProductCardSkeleton } from '@/components/ProductCard';
import { ProductModal } from '@/components/ProductModal';
import { ConversationLog, NoticeList, RefineBar, ResultsHeader, ShortfallNotice, StreamStatus } from '@/components/ResultsChrome';
import { WishlistDrawer } from '@/components/WishlistDrawer';
import {
  addWishlist,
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

  const abortRef = useRef<AbortController>();
  const started = Boolean(summary || busy || products.length);

  const reloadWishlist = useCallback(() => {
    void fetchWishlist().then(setWishlist);
  }, []);

  useEffect(() => {
    getUserId();
    reloadWishlist();
    void fetchProfile().then((profile) => {
      if (!profile && typeof window !== 'undefined' && !window.localStorage.getItem('vibe.onboardingSkipped')) {
        setShowOnboarding(true);
      }
    });
  }, [reloadWishlist]);

  const wishlistIds = useMemo(() => new Set(wishlist.map((w) => w.product.id)), [wishlist]);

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

  const visibleProducts = useMemo(() => {
    let list = products;
    if (organicOnly) list = list.filter((p) => p.listing !== 'SPONSORED');
    if (onlyD2C) list = list.filter((p) => p.source === 'shopify_d2c');
    return list;
  }, [products, organicOnly, onlyD2C]);

  const activeChips = chips.length ? chips : defaultChips(intent);

  return (
    <div className="min-h-screen">
      <TopBar wishlistCount={wishlist.length} onOpenWishlist={() => setWishlistOpen(true)} onHome={() => window.location.reload()} showHome={started} />

      <main className={`mx-auto w-full max-w-6xl px-4 sm:px-6 ${started ? 'pb-24 pt-6' : 'pb-24 pt-10 sm:pt-20'}`}>
        {!started ? (
          <section className="mx-auto max-w-2xl text-center">
            <p className="vibe-label animate-fade-in">Shop by intent. Not by platform.</p>
            <h1 className="mt-4 font-display text-[42px] leading-[1.05] text-ink animate-fade-up sm:text-[64px]">
              What&rsquo;s your vibe?
            </h1>
            <p className="mx-auto mt-4 max-w-lg text-[16px] leading-relaxed text-ink-mute animate-fade-up sm:text-[17px]">
              Tell us what you&rsquo;re looking for. We&rsquo;ll find it across the internet.
            </p>

            <div className="mt-9 animate-fade-up">
              <SearchBox onSubmit={runSearch} busy={busy} />
            </div>

            <div className="mt-8 animate-fade-up">
              <ExampleChips onPick={runSearch} />
            </div>

            <p className="mx-auto mt-10 max-w-md text-[12.5px] leading-relaxed text-ink-faint">
              Vibe searches real Indian merchants and shows real prices and links. It never sells anything itself, and
              never invents a product, price or stock level.
            </p>
          </section>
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

            {summary ? <ShortfallNotice summary={summary} onRelax={refine} /> : null}

            {outfits.length ? (
              <section className="space-y-5">
                <h2 className="font-display text-[24px] text-ink sm:text-[28px]">Complete looks</h2>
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
                <h2 className="font-display text-[24px] text-ink sm:text-[28px]">Best matches</h2>
                {visibleProducts.length ? (
                  <p className="text-[13px] text-ink-mute">{visibleProducts.length} products, ranked by Vibe Match</p>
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
        history={selected ? (wishlist.find((w) => w.product.id === selected.id) as unknown as { history?: never })?.history : undefined}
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
  onOpenWishlist,
  onHome,
  showHome,
}: {
  wishlistCount: number;
  onOpenWishlist: () => void;
  onHome: () => void;
  showHome: boolean;
}) {
  return (
    <div className="sticky top-0 z-30 border-b border-paper-line/70 bg-paper-warm/85 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <button type="button" onClick={showHome ? onHome : undefined} className="flex items-baseline gap-2">
          <span className="font-display text-[21px] tracking-tight text-ink">Vibe</span>
          <span className="hidden text-[11.5px] text-ink-faint sm:inline">Shop by intent</span>
        </button>
        <div className="flex items-center gap-1">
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
