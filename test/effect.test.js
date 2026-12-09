import assert from "node:assert/strict";
import test from "node:test";
import { Cause, Chunk, Effect, Exit, Fiber, Stream } from "effect";
import { AuroraAPIError, AuthenticationError, NotFoundError } from "../dist/index.js";
import { fromOperation, getRequest, iterRequests } from "../dist/effect.js";
import { hang, json, scriptedClient } from "./helpers.js";

test("getRequest is lazy and fails with the typed API error", async () => {
  const { client, requests } = scriptedClient([json(404, { detail: "Unknown request" })]);
  const lookup = getRequest(client, "missing");
  assert.equal(requests.length, 0);

  const error = await Effect.runPromise(Effect.flip(lookup));
  assert.ok(error instanceof NotFoundError);
  assert.ok(error instanceof AuroraAPIError);
  assert.equal(error.detail, "Unknown request");
  assert.equal(requests.length, 1);
});

test("interrupting the Effect aborts the in-flight request", async () => {
  const { client, requests } = scriptedClient([hang]);
  const fiber = Effect.runFork(getRequest(client, "req_1"));
  while (requests.length === 0) await new Promise((resolve) => setTimeout(resolve, 1));
  await Effect.runPromise(Fiber.interrupt(fiber));
  assert.equal(requests[0].signal.aborted, true);
});

test("errors that are not AuroraError become defects", async () => {
  const { client } = scriptedClient([json(200, {})]);
  const exit = await Effect.runPromiseExit(getRequest(client, " "));
  assert.ok(Exit.isFailure(exit));
  assert.ok(Cause.isDie(exit.cause));

  const custom = await Effect.runPromiseExit(fromOperation(() => Promise.reject(new RangeError("x"))));
  assert.ok(Exit.isFailure(custom) && Cause.isDie(custom.cause));
});

test("iterRequests streams every request across pages", async () => {
  const item = (id) => ({ request_id: id, end_user_id: "u", status: "completed", objective: "o", user_details: {}, created_at: "t", updated_at: "t" });
  const { client, requests } = scriptedClient([
    json(200, { requests: [item("a"), item("b")], total: 3, limit: 2, offset: 0 }),
    json(200, { requests: [item("c")], total: 3, limit: 2, offset: 2 }),
  ]);
  const all = await Effect.runPromise(Stream.runCollect(iterRequests(client, { pageSize: 2 })));
  assert.deepEqual(Chunk.toReadonlyArray(all).map((request) => request.request_id), ["a", "b", "c"]);
  assert.equal(requests.length, 2);
});

test("iterRequests fails the stream with the typed API error", async () => {
  const { client } = scriptedClient([json(401, { detail: "Invalid API key" })]);
  const error = await Effect.runPromise(Effect.flip(Stream.runCollect(iterRequests(client))));
  assert.ok(error instanceof AuthenticationError);
});
