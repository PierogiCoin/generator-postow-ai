import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, jsonError } from './api-utils';
import { billingRequests, type BillingRequestContext } from '@server/lib/billingRequestContext';
import {
  billingRequestStore, type BillingRequestStore, type Settlement, type StoredResponse,
} from '@server/lib/billingRequestStore';
import logger from '@server/logger';
import { GenerationDeadlineExceeded, remainingGenerationMs } from '@/shared/config/generationDeadlines';
import { providerFailureResponse } from '@server/lib/providerErrors';
import { IncompleteTextError, type PostCompletion } from '@/shared/postCompletion';

const MAX_REQUEST_BYTES = 32 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
const encoder = new TextEncoder();

function errorResponse(status: number, code: string, message: string, recovery?: { partialText?: string; completion?: PostCompletion }): StoredResponse {
  return { status, kind: 'json', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, message, ...recovery }) };
}

const uncertain = () => errorResponse(503, 'BILLING_STATUS_UNKNOWN',
  'Nie udało się potwierdzić operacji. Ponów ją z tym samym identyfikatorem, aby sprawdzić wynik bez ponownego naliczenia.');
const interrupted = () => errorResponse(499, 'GENERATION_INTERRUPTED',
  'Generowanie przerwano przed ukończeniem. Kredyty nie zostały pobrane.');

function serializedResult(result: Settlement): StoredResponse {
  const response = { ...result.response, headers: { ...result.response.headers } };
  if (result.creditsRemaining !== null) {
    response.headers['x-credits-remaining'] = String(result.creditsRemaining);
    if (response.kind === 'json') {
      const body: unknown = JSON.parse(response.body);
      if (body && typeof body === 'object' && 'creditsRemaining' in body) {
        response.body = JSON.stringify({ ...body, creditsRemaining: result.creditsRemaining });
      }
    }
  }
  if (response.kind === 'sse') {
    response.body += `data: ${JSON.stringify({ event: 'done', creditsRemaining: result.creditsRemaining })}\n\n`;
  }
  return response;
}

function respond(result: Settlement, key: string, replayed = false): NextResponse {
  const response = serializedResult(result);
  return new NextResponse(response.body, {
    status: response.status,
    headers: { ...response.headers, 'Idempotency-Key': key, 'Idempotency-Replayed': String(replayed), 'Cache-Control': 'no-store' },
  });
}

async function fingerprint(req: NextRequest): Promise<string> {
  const hash = createHash('sha256').update(`${req.method}\n${req.nextUrl.pathname}${req.nextUrl.search}\n`);
  const reader = req.clone().body?.getReader();
  if (reader) {
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_REQUEST_BYTES) throw new Error('REQUEST_TOO_LARGE');
        hash.update(value);
      }
    } finally {
      // Do not await cancellation of a cloned (tee'd) request body.
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
  return hash.digest('hex');
}

function responseHeaders(response: Response): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const name of ['content-type', 'x-ai-provider', 'x-ai-model', 'x-cache']) {
    const value = response.headers.get(name);
    if (value) headers[name] = value;
  }
  return headers;
}

/**
 * The claim precedes provider calls. Only a complete, persisted result commits the
 * staged debit. All retries (including another process) use the same DB record.
 */
export function withIdempotentPost(
  handler: (req: NextRequest) => Promise<Response>,
  store: BillingRequestStore = billingRequestStore,
  { accountRequired = false }: { accountRequired?: boolean } = {},
) {
  return async (req: NextRequest): Promise<Response> => {
    const key = req.headers.get('idempotency-key') || '';
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(key)) {
      return respond({ response: errorResponse(400, 'IDEMPOTENCY_KEY_REQUIRED',
        'Wymagany jest identyfikator operacji (Idempotency-Key). Odśwież aplikację i spróbuj ponownie.'), creditsRemaining: null }, key);
    }

    let context: BillingRequestContext;
    let requestId: string;
    try {
      context = { user: await getAuthUser(req) };
      if (accountRequired && context.user.id === 'guest_user_demo') {
        return respond({ response: errorResponse(401, 'AUTH_REQUIRED', 'Zaloguj się, aby uruchomić tę operację.'),
          creditsRemaining: null }, key);
      }
      const claim = await store.begin(context.user.id, key, await fingerprint(req));
      if (claim.state === 'completed' || claim.state === 'failed') return respond(claim, key, true);
      if (claim.state !== 'claimed') {
        const response = claim.state === 'conflict'
          ? errorResponse(409, 'IDEMPOTENCY_CONFLICT', 'Ten identyfikator został już użyty z innymi danymi.')
          : claim.state === 'expired'
            ? errorResponse(410, 'IDEMPOTENCY_EXPIRED', 'Okno odczytu wyniku minęło. Operacja nie zostanie wykonana ponownie.')
            : errorResponse(409, 'REQUEST_IN_PROGRESS', 'Ta operacja jest już przetwarzana. Ponów z tym samym identyfikatorem.');
        return respond({ response, creditsRemaining: null }, key);
      }
      requestId = claim.id;
    } catch (error) {
      if (error instanceof Error && error.message === 'REQUEST_TOO_LARGE') {
        return respond({ response: errorResponse(413, 'REQUEST_TOO_LARGE', 'Żądanie jest zbyt duże.'), creditsRemaining: null }, key);
      }
      // Authentication errors keep their original status. Storage failures fail closed.
      const authError = jsonError(error);
      if (authError.status === 401 || authError.status === 403 || authError.status === 503) return authError;
      logger.error('[Billing] Could not claim request', { error: String(error) });
      return respond({ response: uncertain(), creditsRemaining: null }, key);
    }

    billingRequests.set(req, context);
    let settlement: Promise<Settlement> | undefined;
    const finish = (response: StoredResponse, success: boolean) => {
      settlement ??= store.finish(requestId, context.user.id, response, success, context.debit);
      return settlement;
    };

    try {
      const response = await handler(req);
      const headers = responseHeaders(response);
      const isSse = headers['content-type']?.includes('text/event-stream');
      const isTextStream = response.ok && headers['content-type']?.startsWith('text/plain');
      if (response.ok && (isSse || isTextStream)) {
        return billedStream(req, response, headers, key, Boolean(isSse), finish, context.deadlineAt);
      }

      let body = await response.text();
      if (response.ok && key.startsWith('calfill_') && headers['content-type']?.includes('application/json')) {
        const value: unknown = JSON.parse(body);
        if (value && typeof value === 'object' && 'calendarIdeas' in value) {
          body = JSON.stringify({ ...value, calendarCreditsCharged: context.debit?.amount ?? 0 });
        }
      }
      if (encoder.encode(body).byteLength > MAX_RESPONSE_BYTES) throw new Error('Result exceeds replay storage limit');
      const stored: StoredResponse = { status: response.status, headers, body,
        kind: headers['content-type']?.includes('application/json') ? 'json' : 'text' };
      return respond(await finish(stored, response.ok), key);
    } catch (error) {
      logger.error('[Billing] Request failed', { error: String(error) });
      if (!settlement) {
        try {
          return respond(await finish(errorResponse(500, 'GENERATION_FAILED', 'Nie udało się ukończyć operacji. Kredyty nie zostały pobrane.'), false), key);
        } catch { /* An uncertain commit must never trigger another provider call. */ }
      }
      return respond({ response: uncertain(), creditsRemaining: null }, key);
    } finally {
      billingRequests.delete(req);
    }
  };
}

function billedStream(
  req: NextRequest, response: Response, headers: Record<string, string>, key: string, sse: boolean,
  finish: (response: StoredResponse, success: boolean) => Promise<Settlement>,
  deadlineAt?: number,
): Response {
  const reader = response.body?.getReader();
  let cancelled = false;
  let committing = false;
  let abort: (() => void) | undefined;
  const readWithinDeadline = async (activeReader: ReadableStreamDefaultReader<Uint8Array>) => {
    if (deadlineAt === undefined) return activeReader.read();
    const timeoutMs = remainingGenerationMs(deadlineAt);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        activeReader.read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new GenerationDeadlineExceeded()), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
  const cancel = () => {
    cancelled = true;
    void reader?.cancel().catch(() => {});
    if (!committing) void finish(interrupted(), false).catch(() => {});
    if (abort) req.signal.removeEventListener('abort', abort);
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      abort = () => { cancel(); controller.close(); };
      req.signal.addEventListener('abort', abort, { once: true });
      if (req.signal.aborted) { abort(); return; }
      const decoder = new TextDecoder();
      let pending = '';
      let saved = '';
      let size = 0;
      let doneEvent = false;
      let hasText = false;
      let partialText = '';
      let knownFailure: StoredResponse | undefined;
      const consume = (frame: string) => {
        if (!frame.trim()) return;
        const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
        if (!data) return;
        const event = JSON.parse(data) as { text?: unknown; error?: unknown; code?: unknown; status?: unknown; event?: unknown; partialText?: string; completion?: PostCompletion };
        if (event.error) {
          if (event.completion) throw new IncompleteTextError(event.partialText ?? '', event.completion);
          const error = new Error(String(event.error)) as Error & { code?: string; status?: number };
          if (typeof event.code === 'string') error.code = event.code;
          if (typeof event.status === 'number') error.status = event.status;
          if (!error.code && !error.status) error.name = 'UnclassifiedStreamError';
          throw error;
        }
        if (event.event === 'done') { doneEvent = true; return; }
        if (doneEvent) throw new Error('Data after stream completion');
        if (typeof event.text === 'string' && event.text) {
          partialText += event.text;
          hasText ||= Boolean(event.text.trim());
          saved += `data: ${JSON.stringify({ text: event.text })}\n\n`;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: event.text })}\n\n`));
        } else if (event.event && event.event !== 'done') {
          // Preserve domain events (e.g. completed post analyses) in the
          // persisted idempotent response as well as forwarding them to clients.
          const normalized = `data: ${JSON.stringify(event)}\n\n`;
          saved += normalized;
          controller.enqueue(encoder.encode(normalized));
        }
      };
      try {
        if (!reader) throw new Error('Empty stream');
        while (!cancelled) {
          const { value, done } = await readWithinDeadline(reader);
          if (cancelled) return;
          if (done) break;
          size += value.byteLength;
          if (size > MAX_RESPONSE_BYTES) throw new Error('Stream too large');
          const text = decoder.decode(value, { stream: true });
          if (sse) {
            pending += text;
            const frames = pending.split('\n\n');
            pending = frames.pop() || '';
            frames.forEach(consume);
          } else {
            saved += text;
            hasText ||= Boolean(text.trim());
            controller.enqueue(value);
          }
        }
        if (cancelled) return;
        const tail = decoder.decode();
        if (sse) consume(pending + tail);
        else saved += tail;
        if (!hasText || (sse && !doneEvent)) throw new Error('Incomplete provider stream');
        // Commit boundary: disconnects after this point may be charged; the full
        // result and debit are persisted together and can be replayed with the key.
        committing = true;
        const result = await finish({ status: response.status, headers, body: saved, kind: sse ? 'sse' : 'text' }, true);
        if (cancelled) return;
        if (result.response.status >= 400) {
          knownFailure = result.response;
          throw new Error('Billing rejected completion');
        }
        if (sse) controller.enqueue(encoder.encode(`data: ${JSON.stringify({ event: 'done', creditsRemaining: result.creditsRemaining })}\n\n`));
        controller.close();
      } catch (error) {
        void reader?.cancel().catch(() => {});
        if (cancelled) return;
        let failure = knownFailure ?? uncertain();
        if (!committing) {
          try {
            const classified = providerFailureResponse(error);
            const incomplete = error instanceof Error &&
              (error.message === 'Incomplete provider stream' || error.name === 'UnclassifiedStreamError');
            failure = (await finish(errorResponse(incomplete ? 503 : classified.status,
              incomplete ? 'GENERATION_INTERRUPTED' : classified.code,
              incomplete ? 'Generowanie przerwano przed ukończeniem. Kredyty nie zostały pobrane.' : classified.message,
              { partialText: classified.partialText ?? (partialText || undefined),
                completion: classified.completion ?? (partialText ? { status: 'incomplete', reason: 'provider_interrupted' } : undefined) }), false)).response;
          } catch { /* Report uncertain storage state. */ }
        }
        logger.warn('[Billing] Stream not completed', { error: String(error) });
        if (sse) {
          const details = JSON.parse(failure.body) as { code?: string; error?: string; message: string; partialText?: string; completion?: PostCompletion };
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ ...details, error: details.message, code: details.code ?? details.error })}\n\n`));
          controller.close();
        } else controller.error(error);
      } finally {
        if (abort) req.signal.removeEventListener('abort', abort);
        reader?.releaseLock();
      }
    },
    cancel,
  });
  return new NextResponse(stream, { status: response.status,
    headers: { ...headers, 'Idempotency-Key': key, 'Cache-Control': 'no-store' } });
}
