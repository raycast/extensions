import { addDays } from "date-fns";
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildInvoice,
  initialFormValues,
  invoiceRules,
  paymentTermOf,
  pickBankAccount,
  readPaymentTerm,
} from "@/utils/invoiceForm";

const today = new Date(2026, 11, 15);
const services = [{ name: "Consulting", tax_symbol: "23", quantity: 1, unit_net_price: 10000 }];
const invoice = {
  uuid: "u-1",
  kind: "proforma" as const,
  client_id: 5,
  client_country: "DE",
  invoice_date: "2026-11-02",
  sale_date: "2026-10-31",
  payment_date: "2026-11-16",
  currency: "EUR",
  vat_exchange_date_kind: "pit" as const,
  sale_type: "service" as const,
  payment_method: "transfer" as const,
  bank_account: "PL9",
  vat_exemption_reason: 3,
  notes: "PO 7",
  split_payment: true,
  split_payment_type: "optional" as const,
  seller_signature: "Jan",
  document_markings_ids: [],
};
const rules = { hasForeignCurrency: false, hasForeignClient: false, hasExemptLine: false, hasSaleDate: true };
const allRules = { hasForeignCurrency: true, hasForeignClient: true, hasExemptLine: true, hasSaleDate: true };

test("a new invoice is dated today and leaves the due date to inFakt", () => {
  const values = initialFormValues({ today });
  const payload = buildInvoice({ ...values, client_id: "5", bank_account: "PL1" }, services, { rules });

  assert.deepEqual(payload, {
    kind: "vat",
    client_id: "5",
    invoice_date: "2026-12-15",
    sale_date: "2026-12-15",
    currency: "PLN",
    payment_method: "transfer",
    bank_account: "PL1",
    services,
  });
});

test("dates keep the day the user picked, also just after midnight", () => {
  const values = { ...initialFormValues({ today }), invoice_date: new Date(2026, 11, 31, 0, 5) };
  assert.equal(buildInvoice(values, services, { rules }).invoice_date, "2026-12-31");
});

test("conditional fields are sent only when they apply", () => {
  const values = {
    ...initialFormValues({ today }),
    currency: "EUR",
    vat_exchange_date_kind: "vat",
    sale_type: "service",
    vat_exemption_reason: "1",
  };
  const sent = buildInvoice(values, services, { rules: allRules });
  assert.equal(sent.vat_exchange_date_kind, "vat");
  assert.equal(sent.sale_type, "service");
  assert.equal(sent.vat_exemption_reason, 1);

  const left = buildInvoice(values, services, { rules });
  for (const field of ["vat_exchange_date_kind", "sale_type", "vat_exemption_reason"])
    assert.ok(!(field in left), field);
});

test("the exemption is left to the account's default when none is picked", () => {
  assert.ok(!("vat_exemption_reason" in buildInvoice(initialFormValues({ today }), services, { rules: allRules })));
});

test("a new invoice for a client starts from their defaults", () => {
  const client = { id: 8, days_to_payment: "7", payment_method: "cash" as const, invoice_note: "Thanks" };
  const values = initialFormValues({ today, client });

  assert.deepEqual([values.client_id, values.payment_method, values.notes], ["8", "cash", "Thanks"]);
  assert.equal(values.payment_date?.getTime(), addDays(today, 7).getTime());
});

test("an update goes back to the account's default exemption", () => {
  const values = { ...initialFormValues({ invoice, today }), vat_exemption_reason: "" };
  assert.equal(buildInvoice(values, services, { rules: allRules, invoice }).vat_exemption_reason, null);
});

test("an update keeps the dates, clears emptied notes and never changes the kind", () => {
  const values = initialFormValues({ invoice, today });
  const payload = buildInvoice({ ...values, notes: "" }, services, { rules: allRules, invoice });

  assert.equal(payload.invoice_date, "2026-11-02");
  assert.equal(payload.sale_date, "2026-10-31");
  assert.equal(payload.payment_date, "2026-11-16");
  assert.equal(payload.notes, "");
  assert.ok(!("kind" in payload));
  assert.ok(!("split_payment" in payload));
});

test("a continuous service has a period instead of a sale date", () => {
  const continuous = { ...invoice, sale_date: null, continuous_service_start_on: "2026-11-01" };
  const values = initialFormValues({ invoice: continuous, today });
  const hasSaleDate = invoiceRules({ values, lines: [], invoice: continuous }).hasSaleDate;

  assert.equal(hasSaleDate, false);
  assert.ok(
    !("sale_date" in buildInvoice(values, services, { rules: { ...rules, hasSaleDate }, invoice: continuous })),
  );
});

test("a similar invoice copies the details but gets new dates with the same term", () => {
  const values = initialFormValues({ template: invoice, today });
  const payload = buildInvoice(values, services, { rules: allRules, template: invoice });

  assert.equal(paymentTermOf(invoice), 14);
  assert.deepEqual(payload, {
    kind: "proforma",
    client_id: "5",
    invoice_date: "2026-12-15",
    sale_date: "2026-12-15",
    payment_date: "2026-12-29",
    currency: "EUR",
    vat_exchange_date_kind: "pit",
    sale_type: "service",
    payment_method: "transfer",
    bank_account: "PL9",
    vat_exemption_reason: 3,
    notes: "PO 7",
    split_payment: true,
    split_payment_type: "optional",
    seller_signature: "Jan",
    services,
  });
});

test("a similar invoice does not repeat the period of a continuous service", () => {
  const template = { ...invoice, invoice_date_kind: "continuous_date_end_on" as const };
  const payload = buildInvoice(initialFormValues({ template, today }), services, { rules, template });
  assert.ok(!("invoice_date_kind" in payload));
});

test("a draft restores dates saved as a date or as text", () => {
  const draft = {
    invoice_date: new Date(2026, 11, 1),
    sale_date: new Date(2026, 11, 2).toISOString(),
    payment_date: "x",
  };
  const values = initialFormValues({ draft: { ...draft, notes: "n", kind: "proforma" }, today });

  assert.deepEqual(values.invoice_date, new Date(2026, 11, 1));
  assert.deepEqual(values.sale_date, new Date(2026, 11, 2));
  assert.equal(values.payment_date, null);
  assert.equal(values.notes, "n");
  assert.equal(values.kind, "proforma");
});

test("the rules follow the currency, the client and the lines", () => {
  const values = { ...initialFormValues({ today }), client_id: "5" };
  const line = { source: "product:1", unitNetPrice: "1", quantity: "1" };
  const of = (change: object) => invoiceRules({ values, lines: [], ...change });

  assert.deepEqual(of({}), rules);
  assert.equal(of({ values: { ...values, currency: "EUR" } }).hasForeignCurrency, true);
  assert.equal(of({ clients: [{ id: 5, country: "DE" }] }).hasForeignClient, true);
  assert.equal(of({ clients: [{ id: 5, country: "PL" }] }).hasForeignClient, false);
  assert.equal(of({ clients: [{ id: 5, country: "" }] }).hasForeignClient, false);
  // The client may be gone from the list, but the invoice still knows the country.
  assert.equal(of({ invoice }).hasForeignClient, true);
  assert.equal(of({ values: { ...values, client_id: "6" }, invoice }).hasForeignClient, false);
  assert.equal(of({ lines: [line], products: [{ id: 1, tax_symbol: "zw" }] }).hasExemptLine, true);
  assert.equal(of({ lines: [line], products: [{ id: 1, tax_symbol: "23" }] }).hasExemptLine, false);
});

test("the client's payment term is a number typed as text", () => {
  assert.equal(readPaymentTerm("14"), 14);
  assert.equal(readPaymentTerm("0"), 0);
  for (const empty of ["", null, undefined, "two weeks"]) assert.equal(readPaymentTerm(empty), null);
});

test("the bank account follows the currency, then the account's default", () => {
  const account = (account_number: string, currency: string | null, isDefault = false) => ({
    account_number,
    currency,
    default: isDefault,
  });
  const accounts = [account("A", "PLN"), account("B", null, true), account("C", "EUR")];

  assert.equal(pickBankAccount(accounts, "PLN"), "B");
  assert.equal(pickBankAccount(accounts, "EUR"), "C");
  assert.equal(pickBankAccount(accounts, "USD"), "B");
  assert.equal(pickBankAccount([], "PLN"), "");
});
