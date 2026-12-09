# Aurora TypeScript SDK

Typed client for the [Aurora REST API](https://sdk.aurorax.co/docs/api-reference/introduction), for server-side Node.js (20.3 or later) and Bun. It uses the runtime's `fetch`, has no runtime dependencies, and ships an optional [Effect 3](https://effect.website) entry point.

## Installation

The package is not published to a registry yet. Build a tarball and install it in the consuming project:

```sh
npm ci && npm pack                       # writes aurorax-sdk-<version>.tgz
npm install /path/to/aurorax-sdk-0.1.0.tgz   # or: bun add /path/to/aurorax-sdk-0.1.0.tgz
```

Install `effect@^3` as well if you use `@aurorax/sdk/effect`.

## Quick start

```ts
import { Aurora } from "@aurorax/sdk";

const client = new Aurora(); // reads AURORA_API_KEY

const { request_id } = await client.createRequest({
  objective: "Book a table for two at 7pm tonight",
  user_details: { phone_number: "+14155550188", full_name: "Ada Lovelace" },
  target_options: { search_location: { address: "Mission District, San Francisco" } },
});

const request = await client.getRequest(request_id);
console.log(request.status, request.overall_summary);
```

## Configuration

| Option       | Default                                   | Meaning                                                         |
| ------------ | ----------------------------------------- | --------------------------------------------------------------- |
| `apiKey`     | `process.env.AURORA_API_KEY`              | Project API key. A missing or blank key throws `Error`.         |
| `baseUrl`    | `https://sdk.aurorax.co`                  | API origin; staging is `https://staging.sdk.aurorax.co`. Must be an http(s) URL, else `TypeError`. |
| `timeoutMs`  | `30000`                                   | Timeout of each attempt, not of the whole call with retries.    |
| `maxRetries` | `2`                                       | Retries after the first attempt (up to 3 attempts); `0` disables retries. |
| `fetch`      | global `fetch`                            | Custom fetch implementation, for example for proxies or tests.  |

Every method also accepts `{ signal }`. Aborting it rejects the call with the signal's own abort reason; the call is never retried and the abort is never reported as a timeout. The client keeps the API key in a private field, so it never appears in `console.log`, `util.inspect`, or `JSON.stringify` output.

Every request sends `Authorization: Bearer <key>` and `User-Agent: aurorax-sdk-typescript/<version> <node|bun>/<runtime version>`. The SDK version is exported as `VERSION`.

## Operations

| Method | HTTP |
| ------ | ---- |
| `createRequest(body, { idempotencyKey?, signal? })` | `POST /api/v1/requests` |
| `listRequests({ status?, limit?, offset?, signal? })` | `GET /api/v1/requests` |
| `iterRequests({ status?, pageSize?, signal? })` | every page of `GET /api/v1/requests` |
| `cancelRequest(requestId, body?, { signal? })` | `POST /api/v1/requests/{request_id}/cancel` |
| `submitRequestResponse(requestId, body, { signal? })` | `POST /api/v1/requests/{request_id}/responses` |
| `getRequest(requestId, { signal? })` (alias `requests.get`) | `GET /api/v1/requests/{request_id}` |
| `getCallTranscript(requestId, callId, { signal? })` | `GET /api/v1/requests/{request_id}/calls/{call_id}/transcript` |
| `getCallRecording(requestId, callId, { byteRange?, signal? })` | `GET /api/v1/requests/{request_id}/calls/{call_id}/recording` |
| `listUserPhoneNumbers({ signal? })` | `GET /api/v1/user-phone-numbers` |
| `initiateUserPhoneLink(body, { signal? })` | `POST /api/v1/user-phone-numbers` |
| `triggerUserPhoneLink(phoneNumber, { signal? })` | `POST /api/v1/user-phone-numbers/{phone_number}/triggers` |
| `validateUserPhoneLink(phoneNumber, triggerId, body, { signal? })` | `POST /api/v1/user-phone-numbers/{phone_number}/triggers/{trigger_id}/validate` |
| `unlinkUserPhoneNumber(phoneNumber, { signal? })` | `DELETE /api/v1/user-phone-numbers/{phone_number}` |

Request bodies and responses are typed with the interfaces exported from the package (`CreateSdkRequest`, `RequestDetailResponse`, and the rest of the API schemas); plain object literals work. Fields use the API's snake_case names. Enum types such as `RequestStatus` also accept any other string, so values added to the API later do not break your build. `getCallRecording` returns a `Uint8Array` of `audio/mpeg` bytes and sends `byteRange` as the `Range` header (for example `bytes=0-1048575`). `unlinkUserPhoneNumber` resolves with nothing. Identifiers are percent-encoded as one path segment; a blank, `.` or `..` identifier rejects with `Error`.

## Retries and idempotency

A failed attempt is retried when the failure is a connection error, an SDK timeout, HTTP 408, HTTP 429, or any 5xx, and only when a retry cannot duplicate work:

- `GET` and `DELETE` are always retry-safe.
- A `POST` is retry-safe when it carries an `Idempotency-Key` header. Other `POST`s are retried only on HTTP 429, which the server returns before doing any work.
- 409 and other 4xx responses are never retried, and redirects are not followed.

Before retry `n` (starting at 0) the client waits for the response's `Retry-After` (seconds or an HTTP date) when it is above 0 and at most 60 seconds. A longer delay returns the original API error immediately. Without a usable delay, the client waits `min(0.5 * 2^n, 8)` seconds scaled by a random factor between 0.75 and 1. When retries run out, the last error is thrown.

`createRequest` always sends an `Idempotency-Key`: the `idempotencyKey` you pass, or a random UUID generated once per call. The same key is reused on every retry, so a retried create never starts a second request. Pass your own stable key to also deduplicate across process restarts:

```ts
await client.createRequest(body, { idempotencyKey: `order-${orderId}` });
```

## Errors

Every error the SDK raises for a failed call extends `AuroraError`:

- `AuroraError`
  - `APIConnectionError`: no HTTP response; the original failure is in `cause`.
    - `APITimeoutError`: the SDK's per-attempt `timeoutMs` elapsed.
  - `AuroraAPIError`: a non-2xx response, with `status`, `detail` (the body's `detail` member, else the whole JSON body, else the raw text), `correlationId` (the `x-correlation-id` header, if any) and `headers`. Its message is `Aurora returned HTTP <status>: <detail> (correlation id <id>)`.
    - `BadRequestError` (400), `AuthenticationError` (401), `PaymentRequiredError` (402), `PermissionDeniedError` (403), `NotFoundError` (404), `ConflictError` (409), `UnprocessableEntityError` (422), `RateLimitError` (429), `InternalServerError` (5xx). Other statuses, including 3xx, use `AuroraAPIError` itself.

Invalid arguments (a missing key, a bad base URL, a blank identifier) throw ordinary `Error`, `TypeError` or `RangeError` instead, and aborting your own `signal` rejects with that signal's reason.

```ts
import { AuroraAPIError, ConflictError, NotFoundError } from "@aurorax/sdk";

try {
  await client.cancelRequest(requestId);
} catch (error) {
  if (error instanceof ConflictError) console.log("Already finished");
  else if (error instanceof NotFoundError) console.log("No such request");
  else if (error instanceof AuroraAPIError) console.error(error.status, error.detail, error.correlationId);
  else throw error;
}
```

## Pagination

`listRequests` returns one page (`requests`, `total`, `limit`, `offset`). `iterRequests` is an async generator that walks every page, `pageSize` (default 50, at most 100) requests at a time, and stops at an empty page or once `total` is reached:

```ts
for await (const request of client.iterRequests({ status: "completed" })) {
  console.log(request.request_id, request.overall_summary);
}
```

## Async usage and cancellation

Every method returns a `Promise`. Pass an `AbortSignal` to cancel a call, including during the wait between retries:

```ts
const request = await client.getRequest(requestId, { signal: AbortSignal.timeout(5_000) });
```

## Effect

`@aurorax/sdk/effect` wraps the client in lazy, interruptible Effects whose error channel is `AuroraError`; any other failure, such as an invalid argument, is a defect. Interrupting the fiber aborts the HTTP call.

```ts
import { Effect, Stream } from "effect";
import { Aurora } from "@aurorax/sdk";
import { fromOperation, getRequest, iterRequests } from "@aurorax/sdk/effect";

const client = new Aurora();
const request = await Effect.runPromise(getRequest(client, "req_example"));
const transcript = fromOperation((signal) => client.getCallTranscript("req_example", "call_1", { signal }));
const completed = Stream.runCollect(iterRequests(client, { status: "completed" }));
```

## Development

```sh
npm ci
npm run typecheck     # tsc --noEmit
npm test              # build, then node:test against dist/
npm run test:bun      # build, then bun test ./test
npm run docs          # API reference in site/
npm pack --dry-run    # list the files that would be published
```

The tests use a scripted fake `fetch` and a patched retry sleep, so they make no network calls and need no credentials. CI (`.github/workflows/ci.yml`) runs the same checks on Node 20, 22 and 24, and on Bun.

## Documentation

`npm run docs` generates the API reference for both entry points (`@aurorax/sdk` and `@aurorax/sdk/effect`) from the JSDoc comments with [TypeDoc](https://typedoc.org). Open `site/index.html` afterwards. `typedoc.json` treats every warning as an error, so an undocumented export, an export that is referenced but not exported, or a broken `{@link}` fails the build.
