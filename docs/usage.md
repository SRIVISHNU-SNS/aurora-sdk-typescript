# Using the Aurora TypeScript SDK

## Create a request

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

## Methods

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

Use `for await (const item of client.iterRequests())` to read across pages. Recordings are returned as a `Uint8Array`; pass `byteRange` to download part of a recording.

## Configuration and retries

The client reads `AURORA_API_KEY`. Override it with `apiKey`. For staging, set `baseUrl` to `https://staging.sdk.aurorax.co` and use a staging key. The default `timeoutMs` is 30,000 per attempt. Set `maxRetries` to zero to disable retries. Pass an `AbortSignal` in the call options to cancel a request or its backoff timer.

The client retries GET, DELETE, and request creation up to twice on connection failures, timeouts, HTTP 408, 429, or 5xx. Other POST operations retry only on 429. A `Retry-After` longer than 60 seconds returns the API error immediately.

Request creation reuses one idempotency key across automatic retries. To retry the same operation after a process restart, supply a stable `idempotencyKey`.

## Errors

Catch `AuroraAPIError` for unsuccessful HTTP responses. Inspect `status` and `detail`; include `correlationId` when contacting support. Transport failures raise `APIConnectionError`, including `APITimeoutError`.

## Effect

Install `effect@^3` alongside the SDK. Import `fromOperation` from `@aurorax/sdk/effect` to wrap a call in an interruptible Effect.

```ts
import { Effect } from "effect";
import { Aurora } from "@aurorax/sdk";
import { fromOperation } from "@aurorax/sdk/effect";

const client = new Aurora();
const page = await Effect.runPromise(
  fromOperation((signal) => client.listRequests({ limit: 5, signal })),
);
console.log(page.requests);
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
