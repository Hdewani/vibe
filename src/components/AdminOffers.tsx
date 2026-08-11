'use client';

import { useEffect, useState } from 'react';
import type { Offer, OfferKind, OfferProvider, OfferAudience, CampaignMetrics } from '@/lib/offers/types';

// ---------------------------------------------------------------------------
// Admin — campaign management for the marketing team.
//
// Note: this MVP has no auth layer, so the route is unprotected. That is
// documented as a known limitation in the README; in production this sits
// behind admin authentication.
// ---------------------------------------------------------------------------

const KINDS: { value: OfferKind; label: string }[] = [
  { value: 'flat_discount', label: 'Flat discount (₹)' },
  { value: 'percentage_discount', label: 'Percentage discount (%)' },
  { value: 'first_order', label: 'First-order offer' },
  { value: 'minimum_order', label: 'Minimum-order offer' },
  { value: 'category', label: 'Category offer' },
  { value: 'brand', label: 'Brand offer' },
  { value: 'free_shipping', label: 'Free shipping' },
  { value: 'bank_offer', label: 'Bank / card offer' },
];

const PROVIDERS: { value: OfferProvider; label: string; hint: string }[] = [
  { value: 'vibe', label: 'Vibe', hint: 'Funded by Vibe' },
  { value: 'merchant', label: 'Merchant', hint: 'Funded by the merchant' },
  { value: 'bank', label: 'Bank', hint: 'Card / payment provider' },
  { value: 'affiliate', label: 'Affiliate', hint: 'Affiliate partner promotion' },
];

const AUDIENCES: { value: OfferAudience; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'new_users', label: 'New users' },
  { value: 'returning_users', label: 'Returning users' },
];

const empty: Partial<Offer> = {
  title: '',
  kind: 'flat_discount',
  provider: 'vibe',
  audience: 'all',
  isActive: true,
};

export function AdminOffers({ campaigns }: { campaigns: CampaignMetrics[] }) {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [draft, setDraft] = useState<Partial<Offer>>(empty);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    // The public endpoint only returns offers the visitor is eligible for;
    // the admin needs the full list, inactive campaigns included.
    void fetch('/api/offers/all')
      .then((r) => (r.ok ? r.json() : { offers: [] }))
      .then((d: { offers?: Offer[] }) => setOffers(d.offers ?? []))
      .catch(() => setOffers([]));
  }, []);

  const save = async () => {
    setSaving(true);
    setMessage(undefined);
    const res = await fetch('/api/offers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
    });
    setSaving(false);
    if (!res.ok) {
      setMessage((await res.json().catch(() => ({}))).error ?? 'Could not save the offer');
      return;
    }
    const { offer } = (await res.json()) as { offer: Offer };
    setOffers((prev) => [offer, ...prev.filter((o) => o.id !== offer.id)]);
    setDraft(empty);
    setEditing(false);
    setMessage(`Saved "${offer.title}"`);
  };

  const toggleActive = async (offer: Offer) => {
    const res = await fetch('/api/offers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...offer, isActive: !offer.isActive }),
    });
    if (!res.ok) return;
    const { offer: updated } = (await res.json()) as { offer: Offer };
    setOffers((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  };

  const remove = async (id: string) => {
    await fetch(`/api/offers?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    setOffers((prev) => prev.filter((o) => o.id !== id));
  };

  const field = (key: keyof Offer, value: unknown) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[24px] text-ink">Offers &amp; campaigns</h2>
          <p className="text-[13px] text-ink-mute">
            Promotions shown to shoppers. Every offer must declare who funds it.
          </p>
        </div>
        <button type="button" onClick={() => setEditing((v) => !v)} className="vibe-btn">
          {editing ? 'Cancel' : 'New offer'}
        </button>
      </div>

      {message ? <p className="rounded-lg bg-accent-soft px-3 py-2 text-[13px] text-accent-deep">{message}</p> : null}

      {editing ? (
        <div className="vibe-card space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Text label="Campaign name" value={draft.campaign ?? ''} onChange={(v) => field('campaign', v)} placeholder="Vibe First Order" />
            <Text label="Title (shown to users)" value={draft.title ?? ''} onChange={(v) => field('title', v)} placeholder="Get Flat ₹300 OFF on your first order" />
            <Text label="Coupon code" value={draft.code ?? ''} onChange={(v) => field('code', v.toUpperCase())} placeholder="YOURVIBE" />
            <Select label="Type" value={draft.kind ?? 'flat_discount'} options={KINDS} onChange={(v) => field('kind', v)} />
            <Select
              label="Funded by (disclosure)"
              value={draft.provider ?? 'vibe'}
              options={PROVIDERS.map((p) => ({ value: p.value, label: `${p.label} — ${p.hint}` }))}
              onChange={(v) => field('provider', v)}
            />
            <Select label="Audience" value={draft.audience ?? 'all'} options={AUDIENCES} onChange={(v) => field('audience', v)} />
            <Num label="Discount value (₹ or %)" value={draft.discountValue} onChange={(v) => field('discountValue', v)} />
            <Num label="Maximum discount (₹)" value={draft.maxDiscount} onChange={(v) => field('maxDiscount', v)} />
            <Num label="Minimum order (₹)" value={draft.minimumOrderValue} onChange={(v) => field('minimumOrderValue', v)} />
            <Num label="Per-user limit" value={draft.perUserLimit} onChange={(v) => field('perUserLimit', v)} />
            <Text label="Start date" type="date" value={(draft.startAt ?? '').slice(0, 10)} onChange={(v) => field('startAt', v)} />
            <Text label="Expiry date" type="date" value={(draft.expiresAt ?? '').slice(0, 10)} onChange={(v) => field('expiresAt', v)} />
            <Text label="Merchants (source ids, comma separated)" value={(draft.merchantIds ?? []).join(', ')} onChange={(v) => field('merchantIds', v.split(',').map((s) => s.trim()).filter(Boolean))} placeholder="shopify_d2c, myntra" />
            <Text label="Categories" value={(draft.applicableCategories ?? []).join(', ')} onChange={(v) => field('applicableCategories', v.split(',').map((s) => s.trim()).filter(Boolean))} placeholder="beauty, skincare" />
            <Text label="Brands" value={(draft.brandIds ?? []).join(', ')} onChange={(v) => field('brandIds', v.split(',').map((s) => s.trim()).filter(Boolean))} />
            <Text label="Landing URL" value={draft.landingUrl ?? ''} onChange={(v) => field('landingUrl', v)} placeholder="https://…" />
          </div>

          <Text label="Terms" value={draft.terms ?? ''} onChange={(v) => field('terms', v)} placeholder="Valid on your first order. Minimum order ₹1,499." />

          <div className="flex flex-wrap items-center gap-5">
            <Check label="Active" checked={draft.isActive !== false} onChange={(v) => field('isActive', v)} />
            <Check label="Sponsored (paid merchant campaign)" checked={draft.sponsored === true} onChange={(v) => field('sponsored', v)} />
          </div>

          <p className="text-[11.5px] leading-relaxed text-ink-faint">
            A sponsored offer is labelled in the UI and cannot raise a product&rsquo;s Vibe Match score. Only activate a
            merchant or bank offer once the promotion has actually been agreed and verified.
          </p>

          <button type="button" onClick={save} disabled={saving || !draft.title} className="vibe-btn">
            {saving ? 'Saving…' : 'Save offer'}
          </button>
        </div>
      ) : null}

      <div className="vibe-card divide-y divide-paper-line">
        {offers.length ? (
          offers.map((o) => {
            const metrics = campaigns.find((c) => c.code === o.code || c.campaign === (o.campaign ?? o.title));
            return (
              <div key={o.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-ink">
                    <span className={`h-2 w-2 rounded-full ${o.isActive ? 'bg-accent' : 'bg-ink-faint'}`} />
                    {o.title}
                    {o.code ? <span className="font-mono text-[12px] text-gold-deep">{o.code}</span> : null}
                    {o.sponsored ? (
                      <span className="rounded-pill bg-flag-sponsoredsoft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-flag-sponsored">
                        Sponsored
                      </span>
                    ) : null}
                  </p>
                  <p className="text-[12px] text-ink-mute">
                    {o.campaign ?? 'No campaign'} · funded by {o.provider} · {o.audience ?? 'all'} ·{' '}
                    {o.minimumOrderValue ? `min ₹${o.minimumOrderValue.toLocaleString('en-IN')}` : 'no minimum'} ·{' '}
                    {o.expiresAt ? `ends ${new Date(o.expiresAt).toLocaleDateString('en-IN')}` : 'no expiry'}
                  </p>
                  {metrics ? (
                    <p className="text-[12px] tabular-nums text-ink-faint">
                      {metrics.impressions} impressions · {metrics.codeCopies} copies · {metrics.merchantClicks} merchant clicks ·{' '}
                      {metrics.redemptions !== null ? `${metrics.redemptions} redemptions` : 'redemptions not tracked'}
                      {metrics.conversionRate !== null ? ` · ${Math.round(metrics.conversionRate * 100)}% click-through` : ''}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => { setDraft(o); setEditing(true); }} className="vibe-btn-ghost">
                    Edit
                  </button>
                  <button type="button" onClick={() => toggleActive(o)} className="vibe-btn-ghost">
                    {o.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button type="button" onClick={() => remove(o.id)} className="text-[13px] text-ink-mute hover:text-ink">
                    Delete
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <p className="px-5 py-8 text-center text-[13.5px] text-ink-mute">No offers configured yet.</p>
        )}
      </div>
    </section>
  );
}

function Text({ label, value, onChange, placeholder, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <label className="block">
      <span className="vibe-label mb-1.5 block">{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-paper-line bg-paper px-3 py-2 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-accent/30"
      />
    </label>
  );
}

function Num({ label, value, onChange }: { label: string; value?: number; onChange: (v: number | undefined) => void }) {
  return (
    <label className="block">
      <span className="vibe-label mb-1.5 block">{label}</span>
      <input
        type="number"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
        className="w-full rounded-xl border border-paper-line bg-paper px-3 py-2 text-[13.5px] tabular-nums focus:outline-none focus:ring-2 focus:ring-accent/30"
      />
    </label>
  );
}

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="block">
      <span className="vibe-label mb-1.5 block">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded-xl border border-paper-line bg-paper px-3 py-2 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-accent/30"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-[13.5px] text-ink-soft">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded border-paper-line accent-[#1b6b52]" />
      {label}
    </label>
  );
}
