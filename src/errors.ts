/** Base class of every error the SDK raises for a failed API call. */
export class AuroraError extends Error {
  /** Name of the concrete error class, such as `NotFoundError`; set explicitly so minifiers cannot change it. */
  override name = "AuroraError";
}

/** The request produced no HTTP response; `cause` holds the underlying failure. */
export class APIConnectionError extends AuroraError {
  override name = "APIConnectionError";
}

/** The SDK's own per-attempt timeout (`timeoutMs`) fired. Caller aborts never raise this. */
export class APITimeoutError extends APIConnectionError {
  override name = "APITimeoutError";
}

/** Extra response details attached to an {@link AuroraAPIError}. */
export interface AuroraAPIErrorOptions {
  /** Value of the `x-correlation-id` response header. */
  correlationId?: string;
  /** Response headers. */
  headers?: Headers;
}

/** Aurora answered with a non-2xx status. Status-specific subclasses extend this class. */
export class AuroraAPIError extends AuroraError {
  override name = "AuroraAPIError";
  /** Value of the `x-correlation-id` response header; quote it when you contact support. */
  readonly correlationId: string | undefined;
  /** Response headers. */
  readonly headers: Headers;

  /**
   * @param status HTTP status code.
   * @param detail The body's `detail` member, else the whole JSON body, else the raw text.
   */
  constructor(
    readonly status: number,
    readonly detail: unknown,
    options: AuroraAPIErrorOptions = {},
  ) {
    super(errorMessage(status, detail, options.correlationId));
    this.correlationId = options.correlationId;
    this.headers = options.headers ?? new Headers();
  }

  /** Read a failed response and return the error subclass that matches its status. */
  static async fromResponse(response: Response): Promise<AuroraAPIError> {
    return apiErrorFromResponse(
      response.status,
      response.headers,
      new Uint8Array(await response.arrayBuffer()),
    );
  }
}

/** HTTP 400. */
export class BadRequestError extends AuroraAPIError {
  override name = "BadRequestError";
}

/** HTTP 401: the API key is missing, invalid, or revoked. */
export class AuthenticationError extends AuroraAPIError {
  override name = "AuthenticationError";
}

/** HTTP 402: the project has no remaining credit. */
export class PaymentRequiredError extends AuroraAPIError {
  override name = "PaymentRequiredError";
}

/** HTTP 403. */
export class PermissionDeniedError extends AuroraAPIError {
  override name = "PermissionDeniedError";
}

/** HTTP 404. */
export class NotFoundError extends AuroraAPIError {
  override name = "NotFoundError";
}

/** HTTP 409: the resource state does not allow the operation. Never retried. */
export class ConflictError extends AuroraAPIError {
  override name = "ConflictError";
}

/** HTTP 422: the request failed validation. */
export class UnprocessableEntityError extends AuroraAPIError {
  override name = "UnprocessableEntityError";
}

/** HTTP 429. Retried automatically, honouring `Retry-After`. */
export class RateLimitError extends AuroraAPIError {
  override name = "RateLimitError";
}

/** HTTP 5xx. */
export class InternalServerError extends AuroraAPIError {
  override name = "InternalServerError";
}

const ERROR_BY_STATUS: Record<number, typeof AuroraAPIError> = {
  400: BadRequestError,
  401: AuthenticationError,
  402: PaymentRequiredError,
  403: PermissionDeniedError,
  404: NotFoundError,
  409: ConflictError,
  422: UnprocessableEntityError,
  429: RateLimitError,
};

/** Build the error subclass that matches `status`; used for every non-2xx response. */
export function apiErrorFromResponse(
  status: number,
  headers: Headers,
  body: Uint8Array,
): AuroraAPIError {
  const ErrorClass = status >= 500 ? InternalServerError : (ERROR_BY_STATUS[status] ?? AuroraAPIError);
  const correlationId = headers.get("x-correlation-id") ?? undefined;
  return new ErrorClass(status, detailOf(new TextDecoder().decode(body)), { correlationId, headers });
}

function detailOf(text: string): unknown {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return text;
  }
  if (typeof body === "object" && body !== null && !Array.isArray(body) && "detail" in body) {
    return body.detail;
  }
  return body;
}

function errorMessage(status: number, detail: unknown, correlationId: string | undefined): string {
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  const suffix = correlationId === undefined ? "" : ` (correlation id ${correlationId})`;
  return `Aurora returned HTTP ${status}: ${text}${suffix}`;
}
