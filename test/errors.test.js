import assert from "node:assert/strict";
import test from "node:test";
import {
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
} from "../dist/index.js";
import { json, scriptedClient, text } from "./helpers.js";

async function failure(reply) {
  const { client, requests } = scriptedClient([reply], { maxRetries: 0 });
  const error = await client.getRequest("req_1").then(
    () => assert.fail("expected the call to fail"),
    (error) => error,
  );
  return { error, request: requests[0] };
}

test("each HTTP status maps to its error class", async () => {
  for (const [status, ErrorClass] of [
    [400, BadRequestError],
    [401, AuthenticationError],
    [402, PaymentRequiredError],
    [403, PermissionDeniedError],
    [404, NotFoundError],
    [409, ConflictError],
    [418, AuroraAPIError],
    [422, UnprocessableEntityError],
    [429, RateLimitError],
    [500, InternalServerError],
    [503, InternalServerError],
  ]) {
    const { error } = await failure(json(status, { detail: "nope" }));
    assert.equal(error.constructor, ErrorClass, `HTTP ${status}`);
    assert.equal(error.name, ErrorClass.name);
    assert.equal(error.status, status);
    assert.ok(error instanceof AuroraAPIError);
    assert.ok(error instanceof AuroraError);
  }
});

test("redirects are not followed and surface as AuroraAPIError", async () => {
  const { error, request } = await failure(
    text(307, "", { location: "https://elsewhere.example/api/v1/requests/req_1" }),
  );
  assert.equal(request.redirect, "manual");
  assert.equal(error.constructor, AuroraAPIError);
  assert.equal(error.status, 307);
});

test("detail is the body's detail member, else the whole JSON body, else the raw text", async () => {
  const validation = [{ loc: ["body", "objective"], msg: "Field required", type: "missing" }];
  for (const [reply, detail] of [
    [json(404, { detail: "Unknown request" }), "Unknown request"],
    [json(422, { detail: validation }), validation],
    [json(500, { error: "boom" }), { error: "boom" }],
    [text(502, "Bad gateway"), "Bad gateway"],
  ]) {
    const { error } = await failure(reply);
    assert.deepEqual(error.detail, detail);
  }
});

test("the correlation id and response headers are captured and shown in the message", async () => {
  const { error } = await failure(
    json(404, { detail: "Unknown request" }, { "x-correlation-id": "corr-123", "x-extra": "1" }),
  );
  assert.equal(error.correlationId, "corr-123");
  assert.equal(error.headers.get("x-extra"), "1");
  assert.equal(error.message, "Aurora returned HTTP 404: Unknown request (correlation id corr-123)");

  const { error: anonymous } = await failure(json(422, { detail: [{ msg: "bad" }] }));
  assert.equal(anonymous.correlationId, undefined);
  assert.equal(anonymous.message, 'Aurora returned HTTP 422: [{"msg":"bad"}]');
});

test("AuroraAPIError.fromResponse builds the status-specific subclass", async () => {
  const error = await AuroraAPIError.fromResponse(
    Response.json({ detail: "Missing key" }, { status: 401, headers: { "x-correlation-id": "c1" } }),
  );
  assert.ok(error instanceof AuthenticationError);
  assert.equal(error.detail, "Missing key");
  assert.equal(error.correlationId, "c1");
});

test("a success response that is not JSON raises AuroraError", async () => {
  const { client } = scriptedClient([text(200, "<html>")]);
  await assert.rejects(client.getRequest("req_1"), (error) => {
    assert.equal(error.constructor, AuroraError);
    assert.ok(error.cause instanceof SyntaxError);
    return true;
  });
});

test("every error class sets its name", () => {
  for (const ErrorClass of [AuroraError, APIConnectionError, APITimeoutError]) {
    assert.equal(new ErrorClass("x").name, ErrorClass.name);
  }
  assert.equal(new AuroraAPIError(418, "teapot").name, "AuroraAPIError");
  assert.equal(new AuroraAPIError(418, "teapot").message, "Aurora returned HTTP 418: teapot");
});
