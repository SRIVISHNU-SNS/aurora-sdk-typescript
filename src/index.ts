import type * as Models from "./models.js";
import { APIConnectionError, APITimeoutError, AuroraError, apiErrorFromResponse } from "./errors.js";
import { retryDelayMs, shouldRetry } from "./retry.js";
import { VERSION } from "./version.js";

export type * from "./models.js";
export {
  APIConnectionError,
  APITimeoutError,
  AuroraAPIError,
  AuroraError,
  AuthenticationError,
  BadRequestError,
  ConflictError,
  InternalServerError,
  NotFoundError,
  PaymentRequiredError,
  PermissionDeniedError,
  RateLimitError,
  UnprocessableEntityError,
  type AuroraAPIErrorOptions,
} from "./errors.js";
export { VERSION } from "./version.js";

/** @deprecated Use {@link Models.RequestDetailResponse}. */
export type RequestDetail = Models.RequestDetailResponse;

/** Constructor options for {@link Aurora}. */
export interface AuroraOptions {
  /** Project API key. Defaults to the `AURORA_API_KEY` environment variable. */
  apiKey?: string;
  /** API origin. Defaults to `https://sdk.aurorax.co`. */
  baseUrl?: string;
  /** Timeout of each attempt in milliseconds. Defaults to 30000. */
  timeoutMs?: number;
  /** Retries after the first attempt. Defaults to 2; 0 disables retries. */
  maxRetries?: number;
  /** Fetch implementation. Defaults to the runtime's global `fetch`. */
  fetch?: typeof fetch;
}

/** Options accepted by every operation. */
export interface RequestOptions {
  /** Cancels the call. Its abort reason is rethrown unchanged and the call is not retried. */
  signal?: AbortSignal;
}

/** Options for {@link Aurora.createRequest}. */
export interface CreateRequestOptions extends RequestOptions {
  /** Deduplication key (max 128 characters). A random UUID is generated when omitted. */
  idempotencyKey?: string;
}

/** Options for {@link Aurora.listRequests}. */
export interface ListRequestsOptions extends RequestOptions {
  /** Only return requests in this status. */
  status?: Models.RequestStatus;
  /** Page size, 1 to 100. The server default is 20. */
  limit?: number;
  /** Number of requests to skip. */
  offset?: number;
}

/** Options for {@link Aurora.iterRequests}. */
export interface IterRequestsOptions extends RequestOptions {
  /** Only yield requests in this status. */
  status?: Models.RequestStatus;
  /** Requests fetched per page, 1 to 100. Defaults to 50. */
  pageSize?: number;
}

/** Options for {@link Aurora.getCallRecording}. */
export interface GetCallRecordingOptions extends RequestOptions {
  /** RFC 9110 `Range` header value, for example `bytes=0-1048575`. */
  byteRange?: string;
}

/**
 * Client for the Aurora REST API.
 *
 * Failed attempts are retried with backoff only when a retry cannot duplicate work: GET and
 * DELETE on connection errors, timeouts, 408, 429 and 5xx; POST only on 429 unless it carries an
 * `Idempotency-Key`, which {@link Aurora.createRequest} always sends.
 */
export class Aurora {
  /** Kept for compatibility; same as {@link Aurora.getRequest}. */
  readonly requests: {
    /** Fetch the full snapshot of a request. */
    get(requestId: string, options?: RequestOptions): Promise<Models.RequestDetailResponse>;
  };

  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #timeoutMs: number;
  readonly #maxRetries: number;
  readonly #fetch: typeof fetch;

  /** Throws `Error`, `TypeError` or `RangeError` when an option is missing or invalid. */
  constructor(options: AuroraOptions = {}) {
    this.#apiKey = apiKeyFrom(options.apiKey);
    this.#baseUrl = baseUrlFrom(options.baseUrl);
    this.#timeoutMs = positiveInteger(options.timeoutMs ?? 30_000, "timeoutMs");
    this.#maxRetries = nonNegativeInteger(options.maxRetries ?? 2, "maxRetries");
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.requests = { get: (requestId, requestOptions) => this.getRequest(requestId, requestOptions) };
  }

  /**
   * Start an asynchronous phone request. Always sends an `Idempotency-Key` (the caller's, or a
   * random UUID generated once per call) and reuses it on every retry, so retries never duplicate.
   */
  async createRequest(
    body: Models.CreateSdkRequest,
    options: CreateRequestOptions = {},
  ): Promise<Models.CreateSdkRequestResponse> {
    const idempotencyKey = options.idempotencyKey ?? crypto.randomUUID();
    if (!idempotencyKey.trim()) throw new TypeError("idempotencyKey must not be blank.");
    return this.#json("POST", "requests", {
      body,
      headers: { "Idempotency-Key": idempotencyKey },
      signal: options.signal,
    });
  }

  /** List one page of the project's requests. {@link Aurora.iterRequests} walks every page. */
  async listRequests(options: ListRequestsOptions = {}): Promise<Models.ListRequestsResponse> {
    const { status, limit, offset, signal } = options;
    return this.#json("GET", "requests", { query: { status, limit, offset }, signal });
  }

  /** Yield every request across pages, fetching `pageSize` requests per call. */
  async *iterRequests(
    options: IterRequestsOptions = {},
  ): AsyncGenerator<Models.RequestListItem, void, undefined> {
    const { status, pageSize = 50, signal } = options;
    let offset = 0;
    while (true) {
      const page = await this.listRequests({ status, limit: pageSize, offset, signal });
      yield* page.requests;
      offset += page.requests.length;
      if (page.requests.length === 0 || offset >= page.total) return;
    }
  }

  /** Cancel an active request. As a POST without an idempotency key it is retried only on 429. */
  async cancelRequest(
    requestId: string,
    body?: Models.CancelSdkRequestInput | null,
    options: RequestOptions = {},
  ): Promise<Models.CancelSdkRequestResponse> {
    const path = `requests/${segment(requestId)}/cancel`;
    return this.#json("POST", path, { body, signal: options.signal });
  }

  /** Answer a request's pending clarification form. */
  async submitRequestResponse(
    requestId: string,
    body: Models.SubmitRequestFormResponseRequest,
    options: RequestOptions = {},
  ): Promise<Models.SubmitRequestFormResponseResult> {
    const path = `requests/${segment(requestId)}/responses`;
    return this.#json("POST", path, { body, signal: options.signal });
  }

  /** Fetch the full snapshot of a request: status, pending form, calls, results and summary. */
  async getRequest(
    requestId: string,
    options: RequestOptions = {},
  ): Promise<Models.RequestDetailResponse> {
    return this.#json("GET", `requests/${segment(requestId)}`, { signal: options.signal });
  }

  /** Fetch the speaker-attributed transcript and summary of one call. */
  async getCallTranscript(
    requestId: string,
    callId: string,
    options: RequestOptions = {},
  ): Promise<Models.CallTranscriptResponse> {
    const path = `requests/${segment(requestId)}/calls/${segment(callId)}/transcript`;
    return this.#json("GET", path, { signal: options.signal });
  }

  /** Download a call's audio recording (`audio/mpeg`) as bytes, optionally only a byte range. */
  async getCallRecording(
    requestId: string,
    callId: string,
    options: GetCallRecordingOptions = {},
  ): Promise<Uint8Array> {
    const path = `requests/${segment(requestId)}/calls/${segment(callId)}/recording`;
    const headers = options.byteRange === undefined ? undefined : { Range: options.byteRange };
    const response = await this.#request("GET", path, { headers, signal: options.signal });
    return response.body;
  }

  /** List the caller IDs linked to this project and their verification status. */
  async listUserPhoneNumbers(
    options: RequestOptions = {},
  ): Promise<Models.ListUserPhoneNumbersResponse> {
    return this.#json("GET", "user-phone-numbers", { signal: options.signal });
  }

  /** Register a user-owned E.164 number in `verification_pending` status for OTP verification. */
  async initiateUserPhoneLink(
    body: Models.InitiateUserPhoneLinkRequest,
    options: RequestOptions = {},
  ): Promise<Models.CreateUserPhoneLinkResponse> {
    return this.#json("POST", "user-phone-numbers", { body, signal: options.signal });
  }

  /** Send a new SMS OTP for a pending linked phone number. */
  async triggerUserPhoneLink(
    phoneNumber: string,
    options: RequestOptions = {},
  ): Promise<Models.TriggerUserPhoneLinkResponse> {
    const path = `user-phone-numbers/${segment(phoneNumber)}/triggers`;
    return this.#json("POST", path, { signal: options.signal });
  }

  /** Validate an OTP, which moves the linked phone number to `available`. */
  async validateUserPhoneLink(
    phoneNumber: string,
    triggerId: string,
    body: Models.ValidateUserPhoneLinkRequest,
    options: RequestOptions = {},
  ): Promise<Models.ValidateUserPhoneLinkResponse> {
    const path = `user-phone-numbers/${segment(phoneNumber)}/triggers/${segment(triggerId)}/validate`;
    return this.#json("POST", path, { body, signal: options.signal });
  }

  /** Remove a linked phone number from this project. Resolves with nothing on 204. */
  async unlinkUserPhoneNumber(phoneNumber: string, options: RequestOptions = {}): Promise<void> {
    const path = `user-phone-numbers/${segment(phoneNumber)}`;
    await this.#request("DELETE", path, { signal: options.signal });
  }

  /** Wait between retries; rejects with the signal's reason on abort. Override it to control timing. */
  protected sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const onAbort = () => {
        clearTimeout(timer);
        reject(signal?.reason);
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }

  async #json<T>(method: HttpMethod, path: string, call: Call): Promise<T> {
    const response = await this.#request(method, path, call);
    try {
      return JSON.parse(new TextDecoder().decode(response.body)) as T;
    } catch (error) {
      throw new AuroraError(`Aurora returned invalid JSON with HTTP ${response.status}`, {
        cause: error,
      });
    }
  }

  async #request(method: HttpMethod, path: string, call: Call): Promise<RawResponse> {
    const url = this.#url(path, call.query);
    const headers = this.#headers(call);
    const retrySafe = method !== "POST" || headers["Idempotency-Key"] !== undefined;
    for (let retry = 0; ; retry++) {
      const outcome = await this.#attempt(method, url, headers, call);
      if (!(outcome instanceof AuroraError)) return outcome;
      if (retry >= this.#maxRetries || !shouldRetry(outcome, retrySafe)) throw outcome;
      const delay = retryDelayMs(retry, outcome);
      if (delay === undefined) throw outcome;
      await this.sleep(delay, call.signal);
    }
  }

  async #attempt(
    method: HttpMethod,
    url: string,
    headers: Record<string, string>,
    call: Call,
  ): Promise<RawResponse | AuroraError> {
    call.signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(this.#timeoutMs);
    const signal = call.signal ? AbortSignal.any([call.signal, timeout]) : timeout;
    const send = this.#fetch;
    try {
      const response = await send(url, {
        method,
        headers,
        body: call.body === undefined ? undefined : JSON.stringify(call.body),
        redirect: "manual",
        signal,
      });
      const body = new Uint8Array(await response.arrayBuffer());
      if (response.ok) return { status: response.status, body };
      return apiErrorFromResponse(response.status, response.headers, body);
    } catch (error) {
      if (call.signal?.aborted) throw call.signal.reason;
      if (timeout.aborted) {
        const message = `Aurora did not respond within ${this.#timeoutMs} ms`;
        return new APITimeoutError(message, { cause: error });
      }
      return new APIConnectionError(`Could not reach Aurora: ${String(error)}`, { cause: error });
    }
  }

  #url(path: string, query: Call["query"] = {}): string {
    const url = new URL(`${this.#baseUrl}/api/v1/${path}`);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }
    return url.toString();
  }

  #headers(call: Call): Record<string, string> {
    return {
      Authorization: `Bearer ${this.#apiKey}`,
      Accept: "application/json",
      "User-Agent": USER_AGENT,
      ...(call.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...call.headers,
    };
  }
}

type HttpMethod = "GET" | "POST" | "DELETE";

interface Call {
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

interface RawResponse {
  status: number;
  body: Uint8Array;
}

const DEFAULT_BASE_URL = "https://sdk.aurorax.co";
const USER_AGENT = `aurorax-sdk-typescript/${VERSION} ${runtimeVersion()}`;

function runtimeVersion(): string {
  const bun = (globalThis as { Bun?: { version: string } }).Bun;
  if (bun) return `bun/${bun.version}`;
  return `node/${globalThis.process?.versions?.node ?? "unknown"}`;
}

function apiKeyFrom(apiKey: string | undefined): string {
  const key = apiKey ?? globalThis.process?.env?.AURORA_API_KEY;
  if (!key?.trim()) throw new Error("Pass apiKey or set AURORA_API_KEY.");
  return key;
}

function baseUrlFrom(baseUrl: string = DEFAULT_BASE_URL): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (!URL.canParse(trimmed) || !["http:", "https:"].includes(new URL(trimmed).protocol)) {
    throw new TypeError(`baseUrl must be an absolute http(s) URL, got ${JSON.stringify(baseUrl)}.`);
  }
  return trimmed;
}

function positiveInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer.`);
  }
  return value;
}

function nonNegativeInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative integer.`);
  }
  return value;
}

function segment(id: string): string {
  if (!id.trim() || id === "." || id === "..") throw new Error("An identifier is required.");
  return encodeURIComponent(id);
}
