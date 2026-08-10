import { describe, expect, it } from 'vitest';
import { heuristicIntent, parseAmount, parseBudget, parseColors, parseSize } from '../src/lib/intent/heuristic';
import { expandQueries, intentHeadline, intentSubline } from '../src/lib/intent';
import { mergeLlmIntent } from '../src/lib/intent/llm';

const SWITZERLAND = "I'm going to Switzerland in September/October. I need 3-4 stylish outfits for the trip, I'm a woman, size M, and I want to spend less than ₹3,000 per outfit.";

describe('amount parsing', () => {
  it('parses plain, symbol, comma and shorthand amounts', () => {
    expect(parseAmount('3000')).toBe(3000);
    expect(parseAmount('₹3,000')).toBe(3000);
    expect(parseAmount('rs.2500')).toBe(2500);
    expect(parseAmount('10k')).toBe(10000);
    expect(parseAmount('2.5k')).toBe(2500);
    expect(parseAmount('1 lakh'.replace(' ', ''))).toBe(100000);
  });

  it('rejects nonsense', () => {
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });
});

describe('budget parsing', () => {
  it('reads a per-outfit budget when composing looks', () => {
    const b = parseBudget('3 stylish outfits under ₹3,000 each', true);
    expect(b.perOutfit).toBe(3000);
    expect(b.currency).toBe('INR');
  });

  it('reads a per-item budget for single-product searches', () => {
    const b = parseBudget('running shoes for beginners under ₹6,000', false);
    expect(b.perItem).toBe(6000);
  });

  it('reads a total budget when the user says total', () => {
    const b = parseBudget('minimal workwear wardrobe, ₹10,000 in total', true);
    expect(b.total).toBe(10000);
  });

  it('reads a range', () => {
    const b = parseBudget('jackets between ₹2,000 and ₹5,000', false);
    expect(b.perItem).toBe(5000);
    expect(b.min).toBe(2000);
  });

  it('ignores years', () => {
    const b = parseBudget('trends from 2024 that I like', false);
    expect(b.perItem).toBeUndefined();
  });

  it('detects non-INR currency', () => {
    expect(parseBudget('shoes under $120', false).currency).toBe('USD');
  });
});

describe('colour parsing', () => {
  it('separates wanted from avoided colours', () => {
    expect(parseColors('I want beige tops but no black').colors).toContain('beige');
    expect(parseColors('I want beige tops but no black').avoid).toContain('black');
    expect(parseColors("I don't like black").avoid).toContain('black');
    expect(parseColors('avoid navy and white please').avoid).toContain('navy');
  });
});

describe('size parsing', () => {
  it('reads explicit sizes', () => {
    expect(parseSize('size M')).toBe('M');
    expect(parseSize("I'm a size XL")).toBe('XL');
    expect(parseSize('I wear a S')).toBe('S');
  });
  it('does not hallucinate a size from stray letters', () => {
    expect(parseSize('I love minimal style')).toBeUndefined();
  });
});

describe('the Switzerland reference query', () => {
  const intent = heuristicIntent(SWITZERLAND);

  it('extracts destination, months and season', () => {
    expect(intent.destination?.toLowerCase()).toContain('switzerland');
    expect(intent.travelMonths).toEqual(expect.arrayContaining(['september', 'october']));
    expect(intent.season).toContain('Autumn');
  });

  it('infers a cool, layering-required weather profile', () => {
    expect(intent.weatherProfile?.cold || intent.weatherProfile?.cool).toBe(true);
    expect(intent.weatherProfile?.layeringRequired).toBe(true);
    expect(intent.weatherProfile?.rainPossible).toBe(true);
  });

  it('extracts gender, size, budget, count and mode', () => {
    expect(intent.gender).toBe('women');
    expect(intent.size).toBe('M');
    expect(intent.budgetPerOutfit).toBe(3000);
    expect(intent.itemCount).toBe(4);
    expect(intent.mode).toBe('outfits');
    expect(intent.occasion).toBe('travel');
  });

  it('plans layering slots and expands them into real search phrases', () => {
    const slots = intent.slots.map((s) => s.slot);
    expect(slots).toContain('outerwear');
    expect(slots).toContain('top');
    expect(slots).toContain('bottom');

    const queries = expandQueries(intent).map((q) => q.text);
    expect(queries.length).toBeGreaterThan(5);
    expect(queries.every((q) => q.length < 70)).toBe(true);
    // Never just echoes the user's sentence back at a search engine.
    expect(queries.some((q) => q.includes("I'm going"))).toBe(false);
    expect(queries.some((q) => /jacket|puffer/.test(q))).toBe(true);
    expect(queries.every((q) => q.startsWith('women'))).toBe(true);
  });

  it('produces a headline and subline', () => {
    expect(intentHeadline(intent)).toContain('Trip Edit');
    expect(intentSubline(intent)).toContain('Size M');
    expect(intentSubline(intent)).toContain('3,000');
  });
});

describe('generalisation beyond the reference query', () => {
  it('handles a Diwali outfit request', () => {
    const i = heuristicIntent('I need a Diwali outfit for my sister under ₹5,000.');
    expect(i.occasion).toBe('festive');
    expect(i.gender).toBe('women');
    expect(i.budgetPerOutfit).toBe(5000);
    expect(i.slots.some((s) => s.slot === 'dress')).toBe(true);
  });

  it('handles a skincare routine', () => {
    const i = heuristicIntent('Find skincare for acne-prone skin under ₹2,000.');
    expect(i.domain).toBe('beauty');
    const labels = i.slots.map((s) => s.label.toLowerCase());
    expect(labels.join(' ')).toContain('sunscreen');
    expect(i.slots.every((s) => s.slot === 'beauty')).toBe(true);
    expect(expandQueries(i).some((q) => q.text.includes('acne'))).toBe(true);
  });

  it('handles a gift request', () => {
    const i = heuristicIntent('I need a birthday gift for my husband who loves coffee under ₹3,000.');
    expect(i.gender).toBe('men');
    expect(i.budgetPerItem ?? i.budgetPerOutfit).toBe(3000);
  });

  it('handles gym clothing', () => {
    const i = heuristicIntent('Gym outfits under ₹3,000');
    expect(i.occasion).toBe('gym');
    expect(i.slots.some((s) => s.slot === 'bottom')).toBe(true);
  });

  it('handles beach/tropical destinations with hot-weather slots', () => {
    const i = heuristicIntent('outfits for a Goa trip in May under ₹2,000 each');
    expect(i.weatherProfile?.hot).toBe(true);
    expect(i.slots.some((s) => s.queries.join(' ').includes('linen'))).toBe(true);
  });

  it('inverts the season for the southern hemisphere', () => {
    const i = heuristicIntent('outfits for Australia in December');
    expect(i.weatherProfile?.hot || i.weatherProfile?.cool).toBeTruthy();
  });
});

describe('LLM merge safety', () => {
  const base = heuristicIntent('running shoes for beginners under ₹6,000');

  it('never lets the model overwrite a budget the parser read from the text', () => {
    const merged = mergeLlmIntent(base, { budget_per_item: 99999 });
    expect(merged.budgetPerItem).toBe(6000);
  });

  it('fills gaps the parser left empty', () => {
    const merged = mergeLlmIntent(base, { occasion: 'fitness', style: ['sporty'] });
    expect(merged.occasion).toBe(base.occasion ?? 'fitness');
    expect(merged.style).toBeTruthy();
  });

  it('ignores malformed slot data', () => {
    const merged = mergeLlmIntent(base, { search_queries: [{ label: 'x', slot: 'nonsense', queries: [] }] });
    expect(merged.slots.length).toBeGreaterThan(0);
    expect(merged.slots.every((s) => s.queries.length > 0)).toBe(true);
  });

  it('survives a null response', () => {
    expect(mergeLlmIntent(base, null)).toBe(base);
  });
});
