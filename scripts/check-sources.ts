/**
 * Live source health check.
 *
 * `npm run check:sources`
 *
 * Probes every configured D2C storefront and every configured search provider
 * and prints exactly what is and isn't returning real data right now. This is
 * the script used to decide what the README is allowed to claim.
 */
import { D2C_BRANDS } from '../src/lib/sources/catalog';
import { probeBrand } from '../src/lib/sources/shopify';
import { listProviders } from '../src/lib/search/providers';
import { mapPool } from '../src/lib/util';

const GREEN = '[32m';
const RED = '[31m';
const YELLOW = '[33m';
const DIM = '[2m';
const RESET = '[0m';

async function main() {
  console.log(`\nVibe — live source health check  ${DIM}(${new Date().toISOString()})${RESET}\n`);

  const results = await mapPool(D2C_BRANDS, 6, (b) => probeBrand(b));
  let ok = 0;
  const failed: string[] = [];

  results.forEach((r, i) => {
    const brand = D2C_BRANDS[i];
    if (r.status === 'rejected') {
      failed.push(brand.id);
      console.log(`${RED}●${RESET} ${brand.label.padEnd(26)} ${DIM}${brand.host}${RESET}  probe threw`);
      return;
    }
    const { suggest, feed, sampleTitle, samplePrice, error } = r.value;
    const healthy = suggest || feed;
    if (healthy) ok += 1;
    else failed.push(brand.id);
    const dot = healthy ? `${GREEN}●${RESET}` : `${RED}●${RESET}`;
    const caps = [suggest ? 'search' : null, feed ? 'feed' : null].filter(Boolean).join('+') || 'none';
    const sample = sampleTitle ? `${DIM}e.g. ${sampleTitle.slice(0, 46)} — ₹${samplePrice}${RESET}` : `${YELLOW}${error ?? 'no products'}${RESET}`;
    console.log(`${dot} ${brand.label.padEnd(26)} ${caps.padEnd(12)} ${sample}`);
  });

  console.log(`\n${ok}/${D2C_BRANDS.length} D2C storefronts responding with live product data.`);
  if (failed.length) console.log(`${DIM}Not responding: ${failed.join(', ')}${RESET}`);

  console.log('\nSearch providers:');
  for (const p of listProviders()) {
    const dot = p.configured ? `${GREEN}●${RESET}` : `${DIM}○${RESET}`;
    console.log(`${dot} ${p.id.padEnd(12)} ${p.configured ? 'configured' : 'not configured — set SEARCH_PROVIDER and SEARCH_API_KEY'}`);
  }
  console.log('');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
