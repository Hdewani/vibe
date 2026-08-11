'use client';

import { useEffect, useState } from 'react';
import { AdminOffers } from '@/components/AdminOffers';
import type { CampaignMetrics } from '@/lib/offers/types';

type Stats = {
  campaigns: CampaignMetrics[];
  offerFunnel: { impressions: number; codeCopies: number; merchantClicks: number; comparisons: number };
  searchVolume: number;
  avgLatencyMs: number | null;
  searchesByCategory: { label: string; count: number }[];
  topOccasions: { label: string; count: number }[];
  topIntents: { label: string; count: number }[];
  budgets: { label: string; count: number }[];
  sources: { label: string; successRate: number | null; avgProducts: number; avgLatencyMs: number | null; samples: number }[];
  engagement: {
    productViews: number;
    productClicks: number;
    clickThroughRate: number | null;
    wishlistRate: number | null;
    refinements: number;
    refinementsPerSearch: number | null;
  };
  topBrandsClicked: { label: string; count: number }[];
  sponsoredVsOrganic: { sponsoredClicks: number; organicClicks: number };
};

type SourcesInfo = {
  mode: string;
  llm: string;
  searchProvider: string | null;
  cache: { backend: string; entries: number };
  active: { id: string; label: string; origin: string; health: string; successRate: number | null; samples: number; avgLatencyMs: number | null }[];
  inactive: { id: string; label: string; reason: string }[];
  d2cBrandCount: number;
  unsupported: { label: string; reason: string }[];
};

export default function AdminPage() {
  const [stats, setStats] = useState<Stats>();
  const [info, setInfo] = useState<SourcesInfo>();

  useEffect(() => {
    void fetch('/api/admin/stats').then((r) => r.json()).then(setStats).catch(() => undefined);
    void fetch('/api/sources').then((r) => r.json()).then(setInfo).catch(() => undefined);
  }, []);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <a href="/" className="text-[13px] text-ink-mute underline-offset-2 hover:text-ink hover:underline">
          ← Back to Vibe
        </a>
        <h1 className="mt-3 font-display text-[34px] text-ink">Internal dashboard</h1>
        <p className="mt-1 text-[14px] text-ink-mute">
          Every number here is computed from real recorded events. Empty sections mean no data yet, not zero.
        </p>
      </header>

      {info ? (
        <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Run mode" value={info.mode.toUpperCase()} hint={info.mode === 'demo' ? 'Serving seeded demo data' : 'Serving live merchant data'} />
          <Stat label="LLM" value={info.llm} hint="Used for intent and explanations only" />
          <Stat label="Search provider" value={info.searchProvider ?? 'Not configured'} hint="Unlocks marketplace sources" />
          <Stat label="Cache" value={`${info.cache.backend} · ${info.cache.entries}`} hint="Repeat searches are served from cache" />
        </section>
      ) : null}

      <section className="mb-8">
        <h2 className="mb-3 font-display text-[22px] text-ink">Source health</h2>
        <div className="vibe-card divide-y divide-paper-line">
          {info?.active.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <span className="flex items-center gap-2.5 text-[14px] text-ink">
                <span
                  className={`h-2 w-2 rounded-full ${
                    s.health === 'healthy' ? 'bg-accent' : s.health === 'degraded' ? 'bg-amber-500' : s.health === 'down' ? 'bg-red-500' : 'bg-ink-faint'
                  }`}
                />
                {s.label}
                <span className="text-[12px] text-ink-faint">{s.origin.replace('_', ' ')}</span>
              </span>
              <span className="text-[13px] tabular-nums text-ink-mute">
                {s.samples ? `${Math.round((s.successRate ?? 0) * 100)}% success · ${s.avgLatencyMs}ms · ${s.samples} runs` : 'No searches recorded yet'}
              </span>
            </div>
          ))}
          {info?.inactive.map((s) => (
            <div key={s.id} className="px-5 py-3.5">
              <p className="flex items-center gap-2.5 text-[14px] text-ink-mute">
                <span className="h-2 w-2 rounded-full bg-ink-faint" />
                {s.label} — not configured
              </p>
              <p className="mt-1 pl-[18px] text-[12.5px] leading-relaxed text-ink-faint">{s.reason}</p>
            </div>
          ))}
        </div>
        {info?.unsupported.length ? (
          <details className="mt-3 text-[13px] text-ink-mute">
            <summary className="cursor-pointer">Merchants that cannot supply live data directly ({info.unsupported.length})</summary>
            <ul className="mt-2 space-y-1.5 border-l-2 border-paper-line pl-3">
              {info.unsupported.map((u) => (
                <li key={u.label}>
                  <span className="font-medium text-ink-soft">{u.label}</span> — {u.reason}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {stats ? (
        <>
          <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Searches" value={String(stats.searchVolume)} />
            <Stat label="Avg search latency" value={stats.avgLatencyMs !== null ? `${(stats.avgLatencyMs / 1000).toFixed(1)}s` : '—'} />
            <Stat
              label="Product click-through"
              value={stats.engagement.clickThroughRate !== null ? `${Math.round(stats.engagement.clickThroughRate * 100)}%` : '—'}
              hint={`${stats.engagement.productClicks} clicks / ${stats.engagement.productViews} views`}
            />
            <Stat
              label="Wishlist rate"
              value={stats.engagement.wishlistRate !== null ? `${Math.round(stats.engagement.wishlistRate * 100)}%` : '—'}
            />
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <Panel title="Searches by category" rows={stats.searchesByCategory} />
            <Panel title="Top occasions" rows={stats.topOccasions} />
            <Panel title="Most searched budgets" rows={stats.budgets} />
            <Panel title="Most clicked brands" rows={stats.topBrandsClicked} />
            <Panel title="Top intents" rows={stats.topIntents} />
            <Panel
              title="Sponsored vs organic clicks"
              rows={[
                { label: 'Organic', count: stats.sponsoredVsOrganic.organicClicks },
                { label: 'Sponsored', count: stats.sponsoredVsOrganic.sponsoredClicks },
              ]}
            />
          </section>

          <section className="mt-8">
            <h2 className="mb-3 font-display text-[22px] text-ink">Promotion funnel</h2>
            <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Offer impressions" value={String(stats.offerFunnel.impressions)} />
              <Stat label="Codes copied" value={String(stats.offerFunnel.codeCopies)} />
              <Stat label="Merchant clicks from offers" value={String(stats.offerFunnel.merchantClicks)} />
              <Stat label="Comparisons opened" value={String(stats.offerFunnel.comparisons)} />
            </div>
            <p className="mb-6 text-[12px] leading-relaxed text-ink-faint">
              Redemption and revenue attribution require an affiliate postback or merchant integration. Until one is
              connected, those figures read &ldquo;not tracked&rdquo; rather than showing an estimate.
            </p>
            <AdminOffers campaigns={stats.campaigns ?? []} />
          </section>

          <section className="mt-8">
            <h2 className="mb-3 font-display text-[22px] text-ink">Source performance</h2>
            <div className="vibe-card overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead className="border-b border-paper-line text-left text-ink-mute">
                  <tr>
                    <th className="px-5 py-3 font-medium">Source</th>
                    <th className="px-5 py-3 font-medium">Success</th>
                    <th className="px-5 py-3 font-medium">Avg products</th>
                    <th className="px-5 py-3 font-medium">Avg latency</th>
                    <th className="px-5 py-3 font-medium">Runs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-paper-line">
                  {stats.sources.length ? (
                    stats.sources.map((s) => (
                      <tr key={s.label}>
                        <td className="px-5 py-3 text-ink">{s.label}</td>
                        <td className="px-5 py-3 tabular-nums">{s.successRate !== null ? `${Math.round(s.successRate * 100)}%` : '—'}</td>
                        <td className="px-5 py-3 tabular-nums">{s.avgProducts}</td>
                        <td className="px-5 py-3 tabular-nums">{s.avgLatencyMs !== null ? `${s.avgLatencyMs}ms` : '—'}</td>
                        <td className="px-5 py-3 tabular-nums">{s.samples}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="px-5 py-6 text-center text-ink-mute">
                        No searches recorded yet. Run a search to populate this table.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <p className="text-[14px] text-ink-mute">Loading metrics…</p>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="vibe-card p-4">
      <p className="vibe-label">{label}</p>
      <p className="mt-1.5 font-display text-[24px] leading-tight text-ink">{value}</p>
      {hint ? <p className="mt-1 text-[12px] leading-relaxed text-ink-faint">{hint}</p> : null}
    </div>
  );
}

function Panel({ title, rows }: { title: string; rows: { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="vibe-card p-5">
      <h3 className="mb-3 text-[15px] font-medium text-ink">{title}</h3>
      {rows.length ? (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.label}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="truncate text-ink-soft">{r.label}</span>
                <span className="tabular-nums text-ink">{r.count}</span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-paper-sink">
                <div className="h-1 rounded-full bg-accent" style={{ width: `${(r.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-ink-faint">No data yet.</p>
      )}
    </div>
  );
}
