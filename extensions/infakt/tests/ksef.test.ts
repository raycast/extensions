import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

import { ApiKsef } from "@/api/ksef";
import { PendingTaskError } from "@/api/request";
import { isInKsef, isKsefKind, ksefDocumentOf } from "@/utils/ksef";

const BASE = "https://api.infakt.pl/api/v3";

type Answer = [status: number, body?: unknown] | Error;

function answer(...responses: Answer[]) {
  const calls: string[] = [];
  mock.method(globalThis, "fetch", async (url: string | URL, init: RequestInit = {}) => {
    calls.push(`${init.method ?? "GET"} ${String(url).replace(BASE, "")}`);
    const next = responses.shift();
    if (!next) throw new Error(`Unexpected request: ${url}`);
    if (next instanceof Error) throw next;
    const [status, body] = next;
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  });
  return calls;
}

afterEach(() => mock.restoreAll());

const invoice = { uuid: "u-1" };

test("sending uses the KSeF 2.0 endpoint and returns the document", async () => {
  const calls = answer([200, { status: "sent", ksef_number: null }]);
  assert.equal((await ApiKsef.send(invoice)).status, "sent");
  assert.deepEqual(calls, ["POST /ksef2/documents/u-1/send.json"]);
});

test("a rejection hidden behind HTTP 200 is an error", async () => {
  answer([200, { status: "rejected", status_description: "Faktura nie może zostać wysłana do KSeF." }]);
  await assert.rejects(ApiKsef.send(invoice), /nie może zostać wysłana/);
});

test("a refusal carries inFakt's reason", async () => {
  answer([422, { error: "Integracja z KSeF nie jest aktywna." }]);
  await assert.rejects(ApiKsef.send(invoice), /Integracja z KSeF nie jest aktywna/);
});

test("a refusal in the body of a 200 is not taken for an unknown outcome", async () => {
  answer([200, { success: false, error: "Integracja z KSeF nie jest aktywna." }]);
  await assert.rejects(ApiKsef.send(invoice), /Integracja z KSeF nie jest aktywna/);
});

test("an unknown outcome is pending and is never retried", async () => {
  for (const outcome of [new TypeError("fetch failed"), [502] as [number]]) {
    const calls = answer(outcome);
    await assert.rejects(ApiKsef.send(invoice), PendingTaskError);
    assert.equal(calls.length, 1);
    mock.restoreAll();
  }
});

test("an invoice inFakt never sent has no document", async () => {
  for (const response of [
    [404, { error: "Nie znaleziono" }],
    [422, { error: "Brak" }],
    [200, {}],
  ] as Answer[]) {
    const calls = answer(response);
    assert.equal(await ApiKsef.status(invoice), null);
    assert.deepEqual(calls, ["GET /ksef2/documents/u-1/status.json"]);
    mock.restoreAll();
  }
});

test("a status that cannot be checked is not taken for an unsent invoice", async () => {
  for (const response of [[500], [401, { error: "Brak autoryzacji" }], new TypeError("fetch failed")] as Answer[]) {
    answer(response);
    await assert.rejects(ApiKsef.status(invoice));
    mock.restoreAll();
  }
});

test("only an invoice KSeF refused can still be changed or sent", () => {
  const expected = { pending: true, sent: true, success: true, error: false, rejected: false, something_new: true };
  for (const [status, locked] of Object.entries(expected)) assert.equal(isInKsef({ status }), locked, status);
  assert.equal(isInKsef(null), false);
});

test("a failed resend does not unlock an invoice that already has a number", () => {
  assert.equal(isInKsef({ status: "error", ksef_number: "734-1" }), true);
});

test("the document is read from either place inFakt puts it", () => {
  assert.equal(ksefDocumentOf({ ksef_data: { status: "sent", ksef_number: null } })?.status, "sent");
  assert.deepEqual(ksefDocumentOf({ ksef_number: "734-1" }), { status: "success", ksef_number: "734-1" });
  assert.equal(ksefDocumentOf({ ksef_data: null, ksef_number: null }), null);
});

test("a proforma never goes to KSeF", () => {
  assert.deepEqual(
    ["vat", "correction", "advance", "final", "margin", null, "proforma", "oss"].map((kind) => isKsefKind({ kind })),
    [true, true, true, true, true, true, false, false],
  );
});
