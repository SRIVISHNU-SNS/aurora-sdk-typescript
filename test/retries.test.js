import assert from "node:assert/strict";
import test from "node:test";
import {
  APIConnectionError,
  APITimeoutError,
  AuroraError,
  ConflictError,
  InternalServerError,
} from "../dist/index.js";
import { hang, json, networkError, scriptedClient } from "./helpers.js";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const createBody = { objective: "Call", user_details: { phone_number: "+14155550188", full_name: "Ada" } };
const created = json(202, { request_id: "req_1", status: "processing", created_at: "2026-12-09T10:00:00Z" });
const ok = json(200, { phone_numbers: [] });
const unavailable = json(503, { detail: "Service unavailable" });

function assertBetween(value, low, high) {
  assert.ok(value >= low && value <= high, `${value} is not within [${low}, ${high}]`);
}

test("GET is retried on 503 with jittered exponential backoff", async () => {
  const { client, requests, sleeps } = scriptedClient([unavailable, unavailable, ok]);
  assert.deepEqual(await client.listUserPhoneNumbers(), { phone_numbers: [] });
  assert.equal(requests.length, 3);
  assertBetween(sleeps[0], 375, 500);
  assertBetween(sleeps[1], 750, 1000);
});

test("long Retry-After returns the original error without sleeping", async () => {
  const { client, requests, sleeps } = scriptedClient([json(503, {}, { "Retry-After": "120" }), ok]);
  await assert.rejects(client.listUserPhoneNumbers(), InternalServerError);
  assert.equal(requests.length, 1);
  assert.deepEqual(sleeps, []);
});

test("blank idempotency keys fail before sending", async () => {
  const { client, requests } = scriptedClient([created]);
  for (const idempotencyKey of ["", "  "]) {
    await assert.rejects(client.createRequest(createBody, { idempotencyKey }), /must not be blank/);
  }
  assert.equal(requests.length, 0);
});

test("GET is retried on 408 and 429", async () => {
  for (const status of [408, 429]) {
    const { client, requests } = scriptedClient([json(status, { detail: "again" }), ok]);
    await client.listUserPhoneNumbers();
    assert.equal(requests.length, 2);
  }
});

test("Retry-After within 60 s is honoured, as seconds or as an HTTP date", async () => {
  for (const [retryAfter, low, high] of [
    ["2", 2000, 2000],
    ["0.25", 250, 250],
    [new Date(Date.now() + 5000).toUTCString(), 3000, 5000],
    ["0", 375, 500],
    ["soon", 375, 500],
  ]) {
    const { client, sleeps } = scriptedClient([json(429, { detail: "slow down" }, { "retry-after": retryAfter }), ok]);
    await client.listUserPhoneNumbers();
    assertBetween(sleeps[0], low, high);
  }
});

test("POST without an idempotency key is not retried on 503 or network errors", async () => {
  for (const reply of [unavailable, networkError()]) {
    const { client, requests } = scriptedClient([reply, json(200, {})]);
    await assert.rejects(client.cancelRequest("req_1"), AuroraError);
    assert.equal(requests.length, 1);
  }
});

test("POST without an idempotency key is retried on 429", async () => {
  const cancelled = json(200, { request_id: "req_1", status: "cancelled", cancelled_at: "2026-12-09T10:00:00Z" });
  const { client, requests } = scriptedClient([json(429, { detail: "slow down" }), cancelled]);
  assert.equal((await client.cancelRequest("req_1")).status, "cancelled");
  assert.equal(requests.length, 2);
});

test("409 and other 4xx responses are never retried", async () => {
  const { client, requests } = scriptedClient([json(409, { detail: "Duplicate" }), created]);
  await assert.rejects(client.createRequest(createBody), ConflictError);
  assert.equal(requests.length, 1);

  const lookup = scriptedClient([json(404, { detail: "Unknown request" }), ok]);
  await assert.rejects(lookup.client.getRequest("req_1"), { status: 404 });
  assert.equal(lookup.requests.length, 1);
});

test("maxRetries 0 disables retries", async () => {
  const { client, requests } = scriptedClient([unavailable, ok], { maxRetries: 0 });
  await assert.rejects(client.listUserPhoneNumbers(), InternalServerError);
  assert.equal(requests.length, 1);
});

test("exhausted retries raise the last typed error", async () => {
  const { client, requests, sleeps } = scriptedClient([unavailable]);
  await assert.rejects(client.listUserPhoneNumbers(), (error) => {
    assert.ok(error instanceof InternalServerError);
    assert.equal(error.status, 503);
    assert.equal(error.detail, "Service unavailable");
    return true;
  });
  assert.equal(requests.length, 3);
  assert.equal(sleeps.length, 2);
});

test("createRequest generates one UUID v4 idempotency key and reuses it on every retry", async () => {
  const { client, requests } = scriptedClient([unavailable, networkError(), created]);
  assert.equal((await client.createRequest(createBody)).request_id, "req_1");
  assert.equal(requests.length, 3);
  const keys = requests.map((request) => request.headers.get("idempotency-key"));
  assert.match(keys[0], UUID_V4);
  assert.deepEqual(keys, [keys[0], keys[0], keys[0]]);

  await client.createRequest(createBody);
  assert.notEqual(requests[3].headers.get("idempotency-key"), keys[0]);
});

test("the caller's idempotency key wins and is reused on retries", async () => {
  const { client, requests } = scriptedClient([unavailable, created]);
  await client.createRequest(createBody, { idempotencyKey: "order-42" });
  assert.deepEqual(
    requests.map((request) => request.headers.get("idempotency-key")),
    ["order-42", "order-42"],
  );
});

test("network errors become APIConnectionError with the cause, and GET retries them", async () => {
  const failure = new TypeError("fetch failed");
  const recovered = scriptedClient([networkError(failure), ok]);
  assert.deepEqual(await recovered.client.listUserPhoneNumbers(), { phone_numbers: [] });
  assert.equal(recovered.requests.length, 2);

  const { client, requests } = scriptedClient([networkError(failure)]);
  await assert.rejects(client.listUserPhoneNumbers(), (error) => {
    assert.ok(error instanceof APIConnectionError);
    assert.ok(!(error instanceof APITimeoutError));
    assert.equal(error.cause, failure);
    return true;
  });
  assert.equal(requests.length, 3);
});

test("the SDK timeout raises APITimeoutError and is retried", async () => {
  const timedOut = scriptedClient([hang], { timeoutMs: 20, maxRetries: 0 });
  await assert.rejects(timedOut.client.listUserPhoneNumbers(), (error) => {
    assert.ok(error instanceof APITimeoutError);
    assert.ok(error instanceof APIConnectionError);
    assert.equal(error.name, "APITimeoutError");
    return true;
  });

  const { client, requests } = scriptedClient([hang, ok], { timeoutMs: 20 });
  assert.deepEqual(await client.listUserPhoneNumbers(), { phone_numbers: [] });
  assert.equal(requests.length, 2);
});

test("a caller abort rethrows the caller's reason unchanged and is never retried", async () => {
  const reason = new Error("caller gave up");
  const controller = new AbortController();
  const { client, requests, sleeps } = scriptedClient([
    (request) => {
      setTimeout(() => controller.abort(reason), 5);
      return hang(request);
    },
    ok,
  ]);
  await assert.rejects(client.listUserPhoneNumbers({ signal: controller.signal }), (error) => error === reason);
  assert.equal(requests.length, 1);
  assert.equal(sleeps.length, 0);

  await assert.rejects(client.listUserPhoneNumbers({ signal: controller.signal }), (error) => error === reason);
  assert.equal(requests.length, 1);
});

test("a caller abort during the backoff sleep rethrows the caller's reason", async () => {
  const reason = new Error("caller gave up");
  const controller = new AbortController();
  const { client, requests } = scriptedClient([unavailable], { realSleep: true });
  setTimeout(() => controller.abort(reason), 20);
  await assert.rejects(client.listUserPhoneNumbers({ signal: controller.signal }), (error) => error === reason);
  assert.equal(requests.length, 1);
});
