'use client';

import { useState } from 'react';
import { saveProfile } from '@/lib/client/api';
import type { Gender, StylePreference, UserProfile } from '@/lib/types';

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'women', label: 'Women' },
  { value: 'men', label: 'Men' },
  { value: 'unisex', label: 'Unisex / prefer not to say' },
];

const AGES = ['Under 20', '20–29', '30–39', '40–49', '50+'];
const CATEGORIES = ['top', 'bottom', 'dress', 'outerwear', 'footwear', 'accessory', 'beauty', 'bag', 'gadget'];
const CATEGORY_LABELS: Record<string, string> = {
  top: 'Tops', bottom: 'Bottoms', dress: 'Dresses & ethnic', outerwear: 'Jackets & layers',
  footwear: 'Footwear', accessory: 'Accessories', beauty: 'Beauty & skincare', bag: 'Bags & luggage', gadget: 'Tech',
};
const STYLES: StylePreference[] = ['minimal', 'trendy', 'classic', 'bold', 'streetwear', 'elegant', 'sporty'];
const BUDGETS = [
  { label: 'Under ₹1,000', value: 1000 },
  { label: '₹1,000–3,000', value: 3000 },
  { label: '₹3,000–6,000', value: 6000 },
  { label: '₹6,000+', value: 10000 },
];

export function Onboarding({ onDone, onSkip }: { onDone: (p: UserProfile | null) => void; onSkip: () => void }) {
  const [step, setStep] = useState(0);
  const [gender, setGender] = useState<Gender | undefined>();
  const [ageRange, setAgeRange] = useState<string>();
  const [categories, setCategories] = useState<string[]>([]);
  const [budget, setBudget] = useState<number>();
  const [styles, setStyles] = useState<StylePreference[]>([]);
  const [preferredBrands, setPreferredBrands] = useState('');
  const [avoidBrands, setAvoidBrands] = useState('');
  const [saving, setSaving] = useState(false);

  const toggle = <T,>(list: T[], value: T, setter: (v: T[]) => void) =>
    setter(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const finish = async () => {
    setSaving(true);
    const profile = await saveProfile({
      gender,
      ageRange,
      preferredCategories: categories,
      typicalBudget: budget,
      styles,
      preferredBrands: preferredBrands.split(',').map((s) => s.trim()).filter(Boolean),
      avoidBrands: avoidBrands.split(',').map((s) => s.trim()).filter(Boolean),
      priceRange: budget ? { min: 0, max: budget } : undefined,
    });
    setSaving(false);
    onDone(profile);
  };

  const steps = ['About you', 'Your style', 'Shopping preferences'];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-sm animate-fade-in sm:items-center sm:p-6">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[24px] bg-paper p-6 shadow-modal sm:rounded-[24px] sm:p-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="vibe-label">{steps[step]} · Step {step + 1} of 3</p>
            <h2 className="mt-1.5 font-display text-[26px] leading-tight text-ink">Set up your shopper profile</h2>
            <p className="mt-1 text-[13.5px] text-ink-mute">Takes about 60 seconds. It makes every future search sharper.</p>
          </div>
          <button type="button" onClick={onSkip} className="shrink-0 text-[13px] text-ink-mute underline-offset-2 hover:text-ink hover:underline">
            Skip
          </button>
        </div>

        <div className="mb-6 flex gap-1.5">
          {steps.map((s, i) => (
            <span key={s} className={`h-1 flex-1 rounded-full transition-colors ${i <= step ? 'bg-ink' : 'bg-paper-line'}`} />
          ))}
        </div>

        {step === 0 ? (
          <div className="space-y-6">
            <Field label="I usually shop for">
              <ChipRow options={GENDERS.map((g) => g.label)} selected={GENDERS.find((g) => g.value === gender)?.label} onSelect={(label) => setGender(GENDERS.find((g) => g.label === label)?.value)} />
            </Field>
            <Field label="Age range">
              <ChipRow options={AGES} selected={ageRange} onSelect={setAgeRange} />
            </Field>
            <Field label="Categories you shop most" hint="Pick any number">
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => (
                  <Chip key={c} active={categories.includes(c)} onClick={() => toggle(categories, c, setCategories)}>
                    {CATEGORY_LABELS[c]}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field label="Typical budget per item">
              <ChipRow options={BUDGETS.map((b) => b.label)} selected={BUDGETS.find((b) => b.value === budget)?.label} onSelect={(label) => setBudget(BUDGETS.find((b) => b.label === label)?.value)} />
            </Field>
          </div>
        ) : null}

        {step === 1 ? (
          <Field label="Your style" hint="Pick as many as feel right">
            <div className="flex flex-wrap gap-2">
              {STYLES.map((s) => (
                <Chip key={s} active={styles.includes(s)} onClick={() => toggle(styles, s, setStyles)}>
                  {s[0].toUpperCase() + s.slice(1)}
                </Chip>
              ))}
            </div>
          </Field>
        ) : null}

        {step === 2 ? (
          <div className="space-y-5">
            <Field label="Brands you love" hint="Comma separated — optional">
              <input value={preferredBrands} onChange={(e) => setPreferredBrands(e.target.value)} placeholder="e.g. Nicobar, BlissClub" className="w-full rounded-xl border border-paper-line bg-paper px-3.5 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-accent/30" />
            </Field>
            <Field label="Brands to avoid" hint="Optional">
              <input value={avoidBrands} onChange={(e) => setAvoidBrands(e.target.value)} placeholder="e.g. brands you already own too much of" className="w-full rounded-xl border border-paper-line bg-paper px-3.5 py-2.5 text-[14px] focus:outline-none focus:ring-2 focus:ring-accent/30" />
            </Field>
            <p className="text-[12px] leading-relaxed text-ink-faint">
              Stored on this device against an anonymous id. Vibe never asks for your name, email or address.
            </p>
          </div>
        ) : null}

        <div className="mt-8 flex items-center justify-between gap-3">
          <button type="button" onClick={() => (step === 0 ? onSkip() : setStep(step - 1))} className="text-[14px] text-ink-mute hover:text-ink">
            {step === 0 ? 'Not now' : 'Back'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => (step === 2 ? finish() : setStep(step + 1))}
            className="rounded-pill bg-ink px-6 py-2.5 text-[14px] font-medium text-paper transition-colors hover:bg-accent-deep disabled:opacity-60"
          >
            {step === 2 ? (saving ? 'Saving…' : 'Save profile') : 'Continue'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="vibe-label mb-2.5">
        {label}
        {hint ? <span className="ml-2 font-normal normal-case tracking-normal text-ink-faint">{hint}</span> : null}
      </p>
      {children}
    </div>
  );
}

function ChipRow({ options, selected, onSelect }: { options: string[]; selected?: string; onSelect: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <Chip key={o} active={selected === o} onClick={() => onSelect(o)}>
          {o}
        </Chip>
      ))}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-pill border px-3.5 py-2 text-[13px] font-medium transition-colors ${
        active ? 'border-ink bg-ink text-paper' : 'border-paper-line bg-paper text-ink-soft hover:border-ink/30'
      }`}
    >
      {children}
    </button>
  );
}
