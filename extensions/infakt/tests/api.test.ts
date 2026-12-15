import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

import { ApiInvoice } from "@/api/invoice";
import { ApiProduct } from "@/api/product";
import { PendingTaskError, apiRequest, fetchPage } from "@/api/request";

type Call = { method: string; path: string; body: unknown };

const BASE = "https://api.infakt.pl/api/v3";

/** Answers the requests in order and records them. */
function answer(...responses: [status: number, body?: unknown][]) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (url: string | URL, init: RequestInit = {}) => {
    calls.push({
      method: init.method ?? "GET",
      path: decodeURIComponent(String(url).replace(BASE, "")),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const next = responses.shift();
    if (!next) throw new Error(`Unexpected request: ${url}`);
    const [status, body] = next;
    if (body instanceof Uint8Array) return new Response(new Uint8Array(body), { status });
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  });
  return calls;
}

afterEach(() => mock.restoreAll());

const invoice = { uuid: "u-1", kind: "vat" };
const payload = { invoice: { client_id: "1", payment_method: "transfer", bank_account: "1", services: [] } };

test("a refused request rejects with the reason inFakt gave", async () => {
  answer([422, { error: "Błąd walidacji", errors: { client_id: ["Proszę wybrać klienta."] } }]);
  await assert.rejects(apiRequest("/clients.json"), /client_id: Proszę wybrać klienta\./);

  answer([404, { error: "Nie znaleziono" }]);
  await assert.rejects(ApiInvoice.delete(invoice), /Nie znaleziono/);

  answer([500]);
  await assert.rejects(apiRequest("/clients.json"), /500/);
});

test("a refusal hidden behind HTTP 200 rejects too", async () => {
  answer([200, { uuid: "u-1", number: "1/2026", status: "failure" }]);
  await assert.rejects(ApiInvoice.sendMail(invoice, { print_type: "original" }), /inFakt refused/);
});

test("an empty answer is a success", async () => {
  answer([204]);
  await ApiInvoice.delete(invoice);
});

test("products are updated by uuid", async () => {
  const calls = answer([200, {}]);
  const product = { name: "A", unit: "h", tax_symbol: "23", unit_net_price: 1999 };
  await ApiProduct.update("p-7", { product });
  assert.deepEqual(calls, [{ method: "PUT", path: "/products/p-7.json", body: { product } }]);
});

test("setting a VAT invoice as paid goes by uuid and waits for the task", async () => {
  const calls = answer(
    [201, { invoice_task_reference_number: "ref", processing_code: 100 }],
    [200, { processing_code: 140 }],
    [200, { processing_code: 201 }],
  );
  await ApiInvoice.setAsPaid(invoice, "2026-12-15", { pollInterval: 0 });
  assert.deepEqual(calls, [
    { method: "POST", path: "/async/invoices/u-1/paid.json", body: { paid_date: "2026-12-15" } },
    { method: "GET", path: "/async/invoices/status/ref.json", body: undefined },
    { method: "GET", path: "/async/invoices/status/ref.json", body: undefined },
  ]);
});

test("a task inFakt rejects is an error even though the status request succeeds", async () => {
  answer(
    [201, { invoice_task_reference_number: "ref" }],
    [200, { processing_code: 140, invoice_errors: { payment_method: ["jest nieprawidłowa"] } }],
  );
  await assert.rejects(ApiInvoice.create(payload, { pollInterval: 0 }), /payment_method: jest nieprawidłowa/);
});

test("a status without a processing code means the task is over", async () => {
  answer([201, { invoice_task_reference_number: "ref" }], [200, { invoice_uuid: "u-1" }]);
  await ApiInvoice.setAsPaid(invoice, "2026-12-15", { pollInterval: 0, timeout: 0 });
});

test("an answer that says nothing about the task does not mean it is over", async () => {
  answer([201, { invoice_task_reference_number: "ref" }], [200]);
  await assert.rejects(ApiInvoice.create(payload, { pollInterval: 0, timeout: 0 }), PendingTaskError);
});

test("a task that does not finish in time is reported as pending, not as failed", async () => {
  answer([201, { invoice_task_reference_number: "ref" }], [200, { processing_code: 120 }]);
  await assert.rejects(ApiInvoice.create(payload, { pollInterval: 0, timeout: 0 }), PendingTaskError);
});

test("losing the connection after inFakt took the task is pending, so the user does not create a duplicate", async () => {
  answer([201, { invoice_task_reference_number: "ref" }], [503]);
  await assert.rejects(ApiInvoice.create(payload, { pollInterval: 0, timeout: 0 }), PendingTaskError);
});

test("other document kinds use their own collections", async () => {
  const calls = answer([204], [204], [204], [204]);
  await ApiInvoice.setAsPaid({ uuid: "a", kind: "advance" }, "2026-12-15");
  await ApiInvoice.sendMail({ uuid: "a", kind: "advance" }, { print_type: "original" });
  await ApiInvoice.delete({ uuid: "m", kind: "margin" });
  await ApiInvoice.sendMail({ uuid: "c", kind: "correction" }, { print_type: "original" });
  assert.deepEqual(
    calls.map((call) => call.path),
    [
      "/advance_invoices/a/paid.json",
      "/invoices/a/deliver_via_email.json",
      "/margin_invoices/m.json",
      "/corrective_invoices/c/deliver_via_email.json",
    ],
  );
});

test("fetchPage asks for 100 records and knows when there are more", async () => {
  const calls = answer(
    [200, { metainfo: { total_count: 101 }, entities: Array(100).fill({ id: 1 }) }],
    [200, { metainfo: { total_count: 101 }, entities: [{ id: 2 }] }],
  );
  const loadPage = fetchPage("/invoices.json", { "q[client_id_eq]": "5" });

  assert.equal((await loadPage({ page: 0 })).hasMore, true);
  assert.deepEqual(await loadPage({ page: 1 }), { data: [{ id: 2 }], hasMore: false });
  assert.equal(calls[1].path, "/invoices.json?q[client_id_eq]=5&limit=100&offset=100");
});

test("a PDF comes as bytes from the collection of the document's kind", async () => {
  const pdf = Buffer.from("%PDF-1.7 \u0000\u00ff", "latin1");
  const calls = answer([200, pdf], [200, pdf]);
  assert.deepEqual(await ApiInvoice.downloadPdf(invoice), pdf);
  await ApiInvoice.downloadPdf({ uuid: "c", kind: "correction" });
  assert.deepEqual(
    calls.map((call) => call.path),
    [
      "/invoices/u-1/pdf.json?document_type=original&locale=pl",
      "/corrective_invoices/c/pdf.json?document_type=original&locale=pl",
    ],
  );
});

test("an error sent instead of a PDF is never taken for the file", async () => {
  answer([422, { error: "Nieprawidłowy język dokumentu" }]);
  await assert.rejects(ApiInvoice.downloadPdf(invoice), /Nieprawidłowy język dokumentu/);

  answer([200, { error: "Brak faktury" }]);
  await assert.rejects(ApiInvoice.downloadPdf(invoice), /Brak faktury/);
});

const path = "/invoices/u-1/share_links.json";

test("an active client link is reused", async () => {
  const link = { share_link: "https://app.infakt.pl/x", expiration_date: "2026-12-15" };
  const calls = answer([200, link]);
  assert.deepEqual(await ApiInvoice.shareLink(invoice, "2026-12-15"), link);
  assert.deepEqual(calls, [{ method: "GET", path, body: undefined }]);
});

test("a missing client link is created", async () => {
  const link = { share_link: "https://app.infakt.pl/x", expiration_date: "2027-01-14" };
  const calls = answer([200, {}], [201, link]);
  assert.deepEqual(await ApiInvoice.shareLink(invoice, "2026-12-15"), link);
  assert.deepEqual(
    calls.map((call) => [call.method, call.path]),
    [
      ["GET", path],
      ["POST", path],
    ],
  );
});

test("an expired client link is prolonged, so the address the client has keeps working", async () => {
  const calls = answer(
    [200, { share_link: "https://app.infakt.pl/x", expiration_date: "2026-12-14" }],
    [200, { share_link: "https://app.infakt.pl/x", expiration_date: "2027-01-14" }],
  );
  assert.equal((await ApiInvoice.shareLink(invoice, "2026-12-15")).expiration_date, "2027-01-14");
  assert.deepEqual([calls[1].method, calls[1].path], ["POST", "/invoices/u-1/share_links/prolong.json"]);
});

test("a link inFakt did not return is an error, not an empty clipboard", async () => {
  answer([200, {}], [201, {}]);
  await assert.rejects(ApiInvoice.shareLink(invoice, "2026-12-15"), /did not return/);
});
