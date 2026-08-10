import { recordEvent } from './store';
import type { AnalyticsEvent } from './types';
import { hash, nowIso } from './util';

// ---------------------------------------------------------------------------
// Analytics.
//
// Product/behaviour events only. No names, no emails, no addresses. The user
// id is a random anonymous id generated in the browser; if a real one is ever
// supplied it is hashed before storage.
// ---------------------------------------------------------------------------

let counter = 0;

export function anonymise(userId: string | undefined): string {
  if (!userId) return 'anon';
  return userId.startsWith('anon-') ? userId : `u_${hash(userId)}`;
}

export async function track(
  type: AnalyticsEvent['type'],
  payload: AnalyticsEvent['payload'] = {},
  searchId?: string,
): Promise<void> {
  const event: AnalyticsEvent = {
    id: `${Date.now().toString(36)}-${(counter++).toString(36)}`,
    type,
    at: nowIso(),
    searchId,
    payload,
  };
  await recordEvent(event).catch(() => {
    /* analytics must never break a request */
  });
}
