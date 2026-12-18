// Safe retries for the outside product databases. A temporary problem (a server error, a timeout,
// a dropped connection) is tried once more after a short wait. "Too many requests" is never retried
// at once: the source is left alone until it says it is ready.

/** The source said "too many requests" or "unavailable", or our own limit was reached. */
export class LookupBusy extends Error {
  /** How long to leave this source alone, in milliseconds (0 = not known). */
  retryAfterMs: number;
  constructor(message: string, retryAfterMs = 0) {
    super(message);
    this.retryAfterMs = retryAfterMs;
  }
}

/** A problem that may be gone a moment later (HTTP 500, 502, 504). */
export class TemporaryError extends Error {}

/** Never wait longer than this because a source asked for it (a lookup must not hang for long). */
export const MAX_WAIT_MS = 24 * 60 * 60 * 1000;

/** "Retry-After" is either seconds or a date. Returns milliseconds, or null when it is missing or not understood. */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | null {
  if (!value) return null;
  const text = value.trim();
  if (/^\d+$/.test(text)) return Math.min(Number(text) * 1000, MAX_WAIT_MS);
  const at = Date.parse(text);
  return Number.isNaN(at) ? null : Math.min(Math.max(0, at - now), MAX_WAIT_MS);
}

/** Network failures and timeouts are worth another try. Everything else is not. */
export function isRetryable(err: unknown): boolean {
  if (err instanceof TemporaryError) return true;
  if (err instanceof LookupBusy) return false;
  const name = (err as { name?: string } | null)?.name;
  // fetch() fails with a TypeError when the network is down; AbortSignal.timeout() gives TimeoutError.
  return name === "TimeoutError" || name === "AbortError" || err instanceof TypeError;
}

export interface RetryOptions {
  /** Extra tries after the first one. */
  retries?: number;
  /** First wait in milliseconds. It doubles each time, plus a small random amount. */
  baseMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export async function withRetry<T>(run: (attempt: number) => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { retries = 1, baseMs = 400, sleep = defaultSleep, random = Math.random } = options;
  for (let attempt = 0; ; attempt++) {
    try {
      return await run(attempt);
    } catch (err) {
      if (attempt >= retries || !isRetryable(err)) throw err;
      await sleep(baseMs * 2 ** attempt + Math.floor(random() * baseMs));
    }
  }
}
