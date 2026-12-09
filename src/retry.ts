import { APIConnectionError, AuroraAPIError, type AuroraError } from "./errors.js";

const MAX_RETRY_AFTER_MS = 60_000;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8_000;

/**
 * A POST without an `Idempotency-Key` is retried only on 429, because the server rejected it
 * before doing any work; any other failure may have created the resource already.
 */
export function shouldRetry(error: AuroraError, retrySafe: boolean): boolean {
  if (error instanceof AuroraAPIError) {
    if (error.status === 429) return true;
    return retrySafe && (error.status === 408 || error.status >= 500);
  }
  return retrySafe && error instanceof APIConnectionError;
}

/** Honour a `Retry-After` of up to 60 s, longer delays stop automatic retries. */
export function retryDelayMs(retry: number, error: AuroraError): number | undefined {
  const retryAfter = error instanceof AuroraAPIError ? retryAfterMs(error.headers) : undefined;
  if (retryAfter !== undefined && retryAfter > 0) {
    return retryAfter <= MAX_RETRY_AFTER_MS ? retryAfter : undefined;
  }
  const jitter = 0.75 + Math.random() * 0.25;
  return Math.min(BASE_DELAY_MS * 2 ** retry, MAX_DELAY_MS) * jitter;
}

function retryAfterMs(headers: Headers): number | undefined {
  const value = headers.get("retry-after")?.trim();
  if (!value) return undefined;
  if (/^\d+(\.\d+)?$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : date - Date.now();
}
