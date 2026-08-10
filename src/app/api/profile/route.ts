import { jsonError, optionalText, rateLimit, stringArray, userIdFrom } from '@/lib/http';
import { getProfile, saveProfile } from '@/lib/store';
import type { Gender, StylePreference, UserProfile } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GENDERS: Gender[] = ['women', 'men', 'unisex', 'kids'];
const STYLES: StylePreference[] = ['minimal', 'trendy', 'classic', 'bold', 'streetwear', 'elegant', 'sporty'];

export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = userIdFrom(url.searchParams.get('userId'));
  return Response.json({ profile: await getProfile(userId) });
}

export async function POST(req: Request) {
  const limit = rateLimit(req, 30);
  if (!limit.ok) return jsonError('Too many requests.', 429);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonError('Invalid JSON body');
  }

  const userId = userIdFrom(body.userId);
  const gender = GENDERS.includes(body.gender as Gender) ? (body.gender as Gender) : undefined;
  const styles = (stringArray(body.styles, 7, 20) ?? []).filter((s): s is StylePreference =>
    STYLES.includes(s as StylePreference),
  );
  const budget = typeof body.typicalBudget === 'number' && body.typicalBudget > 0 ? Math.round(body.typicalBudget) : undefined;

  const priceRange =
    body.priceRange && typeof body.priceRange === 'object'
      ? (() => {
          const r = body.priceRange as { min?: unknown; max?: unknown };
          const min = typeof r.min === 'number' ? Math.max(0, Math.round(r.min)) : undefined;
          const max = typeof r.max === 'number' ? Math.round(r.max) : undefined;
          return min !== undefined && max !== undefined && max > min ? { min, max } : undefined;
        })()
      : undefined;

  const sizes =
    body.sizes && typeof body.sizes === 'object'
      ? (() => {
          const s = body.sizes as Record<string, unknown>;
          return {
            top: optionalText(s.top, 'sizes.top', 6)?.toUpperCase(),
            bottom: optionalText(s.bottom, 'sizes.bottom', 6)?.toUpperCase(),
            shoe: optionalText(s.shoe, 'sizes.shoe', 6)?.toUpperCase(),
          };
        })()
      : undefined;

  const profile: Omit<UserProfile, 'updatedAt'> = {
    userId,
    gender,
    ageRange: optionalText(body.ageRange, 'ageRange', 20),
    preferredCategories: stringArray(body.preferredCategories, 12, 24),
    typicalBudget: budget,
    styles,
    preferredBrands: stringArray(body.preferredBrands, 20, 40),
    avoidBrands: stringArray(body.avoidBrands, 20, 40),
    avoidColors: stringArray(body.avoidColors, 12, 20),
    priceRange,
    sizes,
  };

  return Response.json({ profile: await saveProfile(profile) });
}
