import assert from "node:assert/strict";
import test from "node:test";
import { json, scriptedClient } from "./helpers.js";

const UUID = "3f2b8c1e-5d4a-4b6f-9e2d-7c1a0b9f8e6d";
const NOW = "2026-12-09T10:00:00Z";
const PHONE = "+14155550188";

const phoneNumber = {
  id: UUID,
  project_id: UUID,
  linked_phone_number_id: UUID,
  phone_number: PHONE,
  status: "verification_pending",
  created_at: NOW,
  updated_at: NOW,
};
const trigger = { id: UUID, linked_phone_number_id: UUID, status: "attempted" };
const listItem = {
  request_id: "req_1",
  end_user_id: UUID,
  status: "completed",
  objective: "Find a plumber",
  user_details: {},
  created_at: NOW,
  updated_at: NOW,
};
const createBody = {
  objective: "Book a table for two at 7pm",
  user_details: { phone_number: PHONE, full_name: "Ada Lovelace" },
  targets: [{ phone_number: "+14155550100", name: "Chez Panisse" }],
  target_options: { auto_discover_relevant_businesses: false },
};

const operations = [
  {
    name: "createRequest",
    call: (client) => client.createRequest(createBody, { idempotencyKey: "key-1" }),
    method: "POST",
    path: "/api/v1/requests",
    body: createBody,
    headers: { "idempotency-key": "key-1", "content-type": "application/json" },
    reply: json(202, { request_id: "req_1", status: "processing", created_at: NOW }),
  },
  {
    name: "listRequests",
    call: (client) => client.listRequests({ status: "completed", limit: 10, offset: 20 }),
    method: "GET",
    path: "/api/v1/requests",
    query: "?status=completed&limit=10&offset=20",
    reply: json(200, { requests: [listItem], total: 21, limit: 10, offset: 20 }),
  },
  {
    name: "cancelRequest",
    call: (client) => client.cancelRequest("req/1", { reason: "duplicate" }),
    method: "POST",
    path: "/api/v1/requests/req%2F1/cancel",
    body: { reason: "duplicate" },
    reply: json(200, { request_id: "req/1", status: "cancelled", cancelled_at: NOW }),
  },
  {
    name: "submitRequestResponse",
    call: (client) => client.submitRequestResponse("req 1", { form_id: "form_1", answers: { party: 2 } }),
    method: "POST",
    path: "/api/v1/requests/req%201/responses",
    body: { form_id: "form_1", answers: { party: 2 } },
    reply: json(202, { request_id: "req 1", status: "in_progress" }),
  },
  {
    name: "getRequest",
    call: (client) => client.getRequest("req/1"),
    method: "GET",
    path: "/api/v1/requests/req%2F1",
    reply: json(200, {
      ...listItem,
      project_id: UUID,
      status: "a_status_added_later",
      results: [{ id: UUID, vendor_id: "v1", target_name: "Chez Panisse", created_at: NOW, updated_at: NOW }],
      field_added_later: true,
    }),
  },
  {
    name: "getCallTranscript",
    call: (client) => client.getCallTranscript("req_1", "call/1"),
    method: "GET",
    path: "/api/v1/requests/req_1/calls/call%2F1/transcript",
    reply: json(200, {
      call_id: "call/1",
      request_id: "req_1",
      status: "completed",
      completion_category: "talked_to_human",
      items: [{ speaker: "agent", content: "Hello" }],
    }),
  },
  {
    name: "getCallRecording",
    call: (client) => client.getCallRecording("req_1", "call_1", { byteRange: "bytes=0-3" }),
    method: "GET",
    path: "/api/v1/requests/req_1/calls/call_1/recording",
    headers: { range: "bytes=0-3" },
    reply: () => new Response(new Uint8Array([73, 68, 51, 4]), { status: 206, headers: { "content-type": "audio/mpeg" } }),
    expected: new Uint8Array([73, 68, 51, 4]),
  },
  {
    name: "listUserPhoneNumbers",
    call: (client) => client.listUserPhoneNumbers(),
    method: "GET",
    path: "/api/v1/user-phone-numbers",
    reply: json(200, { phone_numbers: [phoneNumber] }),
  },
  {
    name: "initiateUserPhoneLink",
    call: (client) => client.initiateUserPhoneLink({ phone_number: PHONE, label: "Work" }),
    method: "POST",
    path: "/api/v1/user-phone-numbers",
    body: { phone_number: PHONE, label: "Work" },
    reply: json(201, { phone_number: phoneNumber, trigger }),
  },
  {
    name: "triggerUserPhoneLink",
    call: (client) => client.triggerUserPhoneLink(PHONE),
    method: "POST",
    path: "/api/v1/user-phone-numbers/%2B14155550188/triggers",
    reply: json(200, { phone_number: phoneNumber, trigger }),
  },
  {
    name: "validateUserPhoneLink",
    call: (client) => client.validateUserPhoneLink(PHONE, UUID, { otp: "123456" }),
    method: "POST",
    path: `/api/v1/user-phone-numbers/%2B14155550188/triggers/${UUID}/validate`,
    body: { otp: "123456" },
    reply: json(200, { phone_number: { ...phoneNumber, status: "available" } }),
  },
  {
    name: "unlinkUserPhoneNumber",
    call: (client) => client.unlinkUserPhoneNumber(PHONE),
    method: "DELETE",
    path: "/api/v1/user-phone-numbers/%2B14155550188",
    reply: () => new Response(null, { status: 204 }),
    expected: undefined,
  },
];

for (const operation of operations) {
  test(`${operation.name} sends the documented request and returns the parsed body`, async () => {
    const { client, requests } = scriptedClient([operation.reply]);
    const result = await operation.call(client);

    assert.equal(requests.length, 1);
    const [request] = requests;
    assert.equal(request.method, operation.method);
    assert.equal(request.url.origin + request.url.pathname, `https://sdk.aurorax.co${operation.path}`);
    assert.equal(request.url.search, operation.query ?? "");
    assert.deepEqual(request.body, operation.body);
    assert.equal(request.headers.get("accept"), "application/json");
    assert.equal(request.headers.has("content-type"), operation.body !== undefined);
    if (operation.name !== "createRequest") assert.equal(request.headers.has("idempotency-key"), false);
    for (const [name, value] of Object.entries(operation.headers ?? {})) {
      assert.equal(request.headers.get(name), value);
    }

    const expected = "expected" in operation ? operation.expected : await operation.reply().json();
    assert.deepEqual(result, expected);
  });
}

test("iterRequests yields every request across pages", async () => {
  const items = Array.from({ length: 5 }, (_, index) => ({ ...listItem, request_id: `req_${index}` }));
  const page = (request) => {
    const offset = Number(request.url.searchParams.get("offset"));
    const limit = Number(request.url.searchParams.get("limit"));
    return Response.json({ requests: items.slice(offset, offset + limit), total: items.length, limit, offset });
  };
  const { client, requests } = scriptedClient([page]);

  const seen = [];
  for await (const item of client.iterRequests({ status: "completed", pageSize: 2 })) seen.push(item.request_id);

  assert.deepEqual(seen, ["req_0", "req_1", "req_2", "req_3", "req_4"]);
  assert.deepEqual(
    requests.map((request) => request.url.search),
    [
      "?status=completed&limit=2&offset=0",
      "?status=completed&limit=2&offset=2",
      "?status=completed&limit=2&offset=4",
    ],
  );
});

test("iterRequests stops at an empty page and defaults to 50 per page", async () => {
  const { client, requests } = scriptedClient([
    json(200, { requests: [listItem], total: 500, limit: 50, offset: 0 }),
    json(200, { requests: [], total: 500, limit: 50, offset: 1 }),
  ]);

  const seen = [];
  for await (const item of client.iterRequests()) seen.push(item);

  assert.equal(seen.length, 1);
  assert.deepEqual(
    requests.map((request) => request.url.search),
    ["?limit=50&offset=0", "?limit=50&offset=1"],
  );
});
