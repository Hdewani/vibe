import { runSearch } from '@/lib/pipeline';
import { jsonError, logEvent, rateLimit, sanitizeText, stringArray, userIdFrom, ValidationError } from '@/lib/http';
import { getProfile } from '@/lib/store';
import type { PipelineEvent } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Fanning out to many merchants takes longer than a serverless platform's
// default 10s ceiling. Raise it so a slow source cannot truncate the stream.
export const maxDuration = 60;

/**
 * POST /api/search
 *
 * Streams newline-delimited JSON pipeline events so the UI can render results
 * as each source responds, rather than waiting for the slowest one.
 */
export async function POST(req: Request) {
  const limit = rateLimit(req);
  if (!limit.ok) return jsonError('Too many searches. Please wait a moment.', 429, { retryAfter: limit.retryAfter });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonError('Invalid JSON body');
  }

  let query: string;
  try {
    query = sanitizeText(body.query, 'query', 400);
  } catch (e) {
    return jsonError(e instanceof ValidationError ? e.message : 'Invalid request');
  }

  const userId = userIdFrom(body.userId);
  const organicOnly = body.organicOnly === true;
  const onlySources = stringArray(body.onlySources, 12, 32);
  const profile = (await getProfile(userId)) ?? undefined;

  const startedAt = Date.now();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: PipelineEvent) => {
        controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      };
      try {
        for await (const event of runSearch({ query, userId, profile, organicOnly, onlySources })) {
          send(event);
        }
      } catch (e) {
        logEvent('search.error', { message: (e as Error).message });
        send({
          type: 'notice',
          level: 'error',
          message: 'Something went wrong while searching. Some sources may be unavailable — please try again.',
        });
      } finally {
        logEvent('search.complete', { userId, latencyMs: Date.now() - startedAt });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
