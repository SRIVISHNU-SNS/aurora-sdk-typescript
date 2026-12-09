import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inspect } from "node:util";
import { Aurora, VERSION } from "../dist/index.js";
import { API_KEY, json, scriptedClient } from "./helpers.js";

test("VERSION equals the package.json version", () => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(VERSION, manifest.version);
});

test("every request carries the bearer key and the SDK User-Agent", async () => {
  const { client, requests } = scriptedClient([json(200, { phone_numbers: [] })]);
  await client.listUserPhoneNumbers();
  const runtime = globalThis.Bun ? `bun/${globalThis.Bun.version}` : `node/${process.versions.node}`;
  assert.equal(requests[0].headers.get("authorization"), `Bearer ${API_KEY}`);
  assert.equal(requests[0].headers.get("user-agent"), `aurorax-sdk-typescript/${VERSION} ${runtime}`);
});

test("the API key falls back to AURORA_API_KEY and must not be blank", async () => {
  const saved = process.env.AURORA_API_KEY;
  try {
    process.env.AURORA_API_KEY = "ask_from_env";
    let authorization;
    const client = new Aurora({
      fetch: async (_url, init) => {
        authorization = new Headers(init.headers).get("authorization");
        return Response.json({ phone_numbers: [] });
      },
    });
    await client.listUserPhoneNumbers();
    assert.equal(authorization, "Bearer ask_from_env");

    delete process.env.AURORA_API_KEY;
    assert.throws(() => new Aurora(), /AURORA_API_KEY/);
    assert.throws(() => new Aurora({ apiKey: "  " }), /AURORA_API_KEY/);
  } finally {
    if (saved === undefined) delete process.env.AURORA_API_KEY;
    else process.env.AURORA_API_KEY = saved;
  }
});

test("the base URL defaults to production, keeps a path prefix, and must be http(s)", async () => {
  const { client, requests } = scriptedClient([json(200, { phone_numbers: [] })]);
  await client.listUserPhoneNumbers();
  assert.equal(requests[0].url.href, "https://sdk.aurorax.co/api/v1/user-phone-numbers");

  const staging = scriptedClient([json(200, { phone_numbers: [] })], {
    baseUrl: "https://staging.sdk.aurorax.co/proxy//",
  });
  await staging.client.listUserPhoneNumbers();
  assert.equal(
    staging.requests[0].url.href,
    "https://staging.sdk.aurorax.co/proxy/api/v1/user-phone-numbers",
  );

  assert.throws(() => new Aurora({ apiKey: API_KEY, baseUrl: "sdk.aurorax.co" }), TypeError);
  assert.throws(() => new Aurora({ apiKey: API_KEY, baseUrl: "ftp://sdk.aurorax.co" }), TypeError);
});

test("timeoutMs and maxRetries are validated", () => {
  assert.throws(() => new Aurora({ apiKey: API_KEY, timeoutMs: 0 }), RangeError);
  assert.throws(() => new Aurora({ apiKey: API_KEY, maxRetries: -1 }), RangeError);
  assert.throws(() => new Aurora({ apiKey: API_KEY, maxRetries: 1.5 }), RangeError);
});

test("blank, '.' and '..' identifiers are rejected before any request is sent", async () => {
  const { client, requests } = scriptedClient([json(200, {})]);
  for (const id of ["", "  ", ".", ".."]) {
    await assert.rejects(client.getRequest(id), { message: "An identifier is required." });
    await assert.rejects(client.unlinkUserPhoneNumber(id), Error);
  }
  assert.equal(requests.length, 0);
});

test("the API key never appears in inspect or JSON output of the client", () => {
  const client = new Aurora({ apiKey: API_KEY });
  assert.ok(!inspect(client, { showHidden: true, depth: Infinity }).includes(API_KEY));
  assert.ok(!JSON.stringify(client).includes(API_KEY));
  assert.ok(!String(client).includes(API_KEY));
});

test("the legacy requests.get alias fetches a request", async () => {
  const { client, requests } = scriptedClient([json(200, { request_id: "req_1", status: "completed" })]);
  assert.equal((await client.requests.get("req/1")).status, "completed");
  assert.equal(requests[0].url.pathname, "/api/v1/requests/req%2F1");
});
