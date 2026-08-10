/**
 * Live end-to-end verification against real sources.
 *
 *   npm run e2e:live
 *   npm run e2e:live -- "Find skincare for acne-prone skin under ₹2,000"
 *
 * Unlike the unit suite (which stubs the network), this hits the real
 * storefronts. It asserts the acceptance criteria from the product brief:
 * real products, real prices, working merchant links, multiple sources,
 * match scores and recommendation reasons.
 */
import { runSearchToCompletion } from '../src/lib/pipeline';
import { config } from '../src/lib/config';
import { searchProviderName } from '../src/lib/search/providers';
import { llmDescription } from '../src/lib/llm/client';

const DEFAULT_QUERY =
  "I'm going to Switzerland in September and October. Find me stylish women's outfits under ₹3,000.";

const G = '[32m';
const R = '[31m';
const Y = '[33m';
const D = '[2m';
const X = '[0m';

let failures = 0;
function check(label: string, ok: boolean, detail = '') {
  if (!ok) failures += 1;
  console.log(`${ok ? `${G}PASS${X}` : `${R}FAIL${X}`}  ${label}${detail ? `  ${D}${detail}${X}` : ''}`);
}

async function main() {
  const query = process.argv.slice(2).join(' ') || DEFAULT_QUERY;

  console.log(`\n${D}mode=${config.mode}  llm=${llmDescription()}  searchProvider=${searchProviderName() ?? 'none'}${X}`);
  console.log(`\nQuery: "${query}"\n`);

  const started = Date.now();
  const result = await runSearchToCompletion({ query, userId: 'live-e2e' });
  const elapsed = Date.now() - started;

  console.log(`${D}Completed in ${(elapsed / 1000).toFixed(1)}s${X}\n`);

  // --- Sources -------------------------------------------------------------
  console.log('Sources:');
  for (const s of result.sources) {
    const dot = s.status === 'ok' ? `${G}●${X}` : s.status === 'empty' ? `${D}○${X}` : `${Y}●${X}`;
    console.log(`  ${dot} ${s.sourceLabel.padEnd(22)} ${String(s.productCount).padStart(3)} products  ${s.latencyMs}ms  ${s.message ?? ''}`);
  }
  if (result.notices.length) {
    console.log(`\n${D}Notices:${X}`);
    result.notices.forEach((n) => console.log(`  ${D}- ${n}${X}`));
  }

  // --- Products ------------------------------------------------------------
  console.log('\nTop results:');
  for (const p of result.products.slice(0, 8)) {
    console.log(`  ${String(p.match?.score ?? 0).padStart(3)}%  ${p.sourceLabel.padEnd(20)} ₹${String(p.price).padEnd(6)} ${p.title.slice(0, 52)}`);
    console.log(`        ${D}${p.productUrl}${X}`);
    console.log(`        ${D}why: ${p.match?.explanation}${X}`);
  }

  if (result.outfits.length) {
    console.log('\nComposed looks:');
    for (const o of result.outfits) {
      console.log(`  ${o.name} — ${o.items.length} items — ₹${o.total}${o.budget ? ` / ₹${o.budget}` : ''} ${o.withinBudget ? `${G}within budget${X}` : `${Y}over budget${X}`}`);
      o.items.forEach((i) => console.log(`     ${D}- [${i.sourceLabel}] ${i.title.slice(0, 46)} ₹${i.price}${X}`));
      console.log(`     ${D}${o.explanation}${X}`);
    }
  }

  // --- Assertions -----------------------------------------------------------
  console.log('\nAcceptance criteria:');
  check('Intent was extracted', Boolean(result.intent), result.intent?.parsedBy);
  check('Search queries were generated', (result.intent?.slots.length ?? 0) > 0, `${result.intent?.slots.length} slots`);
  check('At least one source responded', result.sources.some((s) => s.status === 'ok'));
  check('Real products were returned', result.products.length > 0, `${result.products.length} products`);
  check(
    'Every product has a real price in INR',
    result.products.every((p) => p.price > 0 && p.currency === 'INR'),
  );
  check(
    'Every product has a working-looking merchant URL',
    result.products.every((p) => /^https:\/\/[^/]+\.[a-z]{2,}/i.test(p.productUrl)),
  );
  check('Every product names its source', result.products.every((p) => p.sourceLabel.length > 0));
  check('Every product has a Vibe Match score', result.products.every((p) => typeof p.match?.score === 'number'));
  check('Every product has a recommendation reason', result.products.every((p) => (p.match?.explanation.length ?? 0) > 10));
  check('Every product has a checked-at timestamp', result.products.every((p) => Date.parse(p.lastCheckedAt) > 0));
  check('No demo data leaked into live mode', config.mode === 'demo' || result.products.every((p) => p.dataOrigin !== 'demo'));
  check(
    'Availability is only claimed where the source confirmed it',
    result.products.every((p) => p.availability !== 'in_stock' || p.dataOrigin === 'merchant_api' || p.dataOrigin === 'affiliate_feed'),
  );
  const distinctSources = new Set(result.products.map((p) => p.sourceLabel)).size;
  check('Results come from more than one merchant', distinctSources >= 2, `${distinctSources} distinct merchants`);
  check('Search completed in under 20s', elapsed < 20000, `${(elapsed / 1000).toFixed(1)}s`);

  // --- Link verification -----------------------------------------------------
  console.log('\nVerifying merchant links (HEAD requests):');
  const sample = result.products.slice(0, 5);
  let linksOk = 0;
  for (const p of sample) {
    try {
      const res = await fetch(p.productUrl, { method: 'HEAD', redirect: 'follow' });
      const ok = res.status < 400;
      if (ok) linksOk += 1;
      console.log(`  ${ok ? `${G}${res.status}${X}` : `${R}${res.status}${X}`}  ${p.productUrl}`);
    } catch (e) {
      console.log(`  ${R}ERR${X}  ${p.productUrl}  ${D}${(e as Error).message}${X}`);
    }
  }
  check('Merchant links resolve', sample.length === 0 || linksOk >= Math.ceil(sample.length * 0.6), `${linksOk}/${sample.length}`);

  console.log(
    failures === 0
      ? `\n${G}All acceptance criteria passed.${X}\n`
      : `\n${R}${failures} criteria failed.${X} If sources are unreachable, check your network and run \`npm run check:sources\`.\n`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
