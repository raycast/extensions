import assert from "node:assert/strict";
import { test } from "node:test";

import type { WidgetInvoice } from "@/utils/widgets";
import { amountDue, dueLabel, goalProgress, monthlySales, receivables, unpaidInvoices } from "@/utils/widgets";

const today = new Date(2026, 11, 15);
const invoice = (details: Partial<WidgetInvoice>): WidgetInvoice => ({
  uuid: "u",
  kind: "vat",
  status: "sent",
  currency: "PLN",
  invoice_date: "2026-12-01",
  payment_date: "2026-12-20",
  net_price: 10000,
  gross_price: 12300,
  left_to_pay: 12300,
  ...details,
});

test("the amount due leaves out what was already paid", () => {
  assert.equal(amountDue(invoice({ left_to_pay: 2300 })), 2300);
  assert.equal(amountDue(invoice({ left_to_pay: null })), 12300);
  assert.equal(amountDue(invoice({ left_to_pay: 0 })), 0);
  // On an advance invoice the prices are of the whole order.
  assert.equal(amountDue(invoice({ kind: "advance", advance_price: 4000, left_to_pay: -8300 })), 4000);
});

test("unpaid invoices are the issued ones someone has to pay, the oldest due date first", () => {
  const invoices = [
    invoice({ uuid: "later", payment_date: "2027-01-10" }),
    invoice({ uuid: "no date", payment_date: null }),
    invoice({ uuid: "overdue", payment_date: "2026-12-01", status: "printed" }),
    invoice({ uuid: "draft", status: "draft" }),
    invoice({ uuid: "paid", status: "paid" }),
    invoice({ uuid: "paid date", paid_date: "2026-12-02" }),
    invoice({ uuid: "proforma", kind: "proforma" }),
    invoice({ uuid: "refund", kind: "correction", left_to_pay: -500 }),
  ];
  assert.deepEqual(
    unpaidInvoices(invoices).map(({ uuid }) => uuid),
    ["overdue", "later", "no date"],
  );
});

test("a due date is told in days", () => {
  const label = (payment_date: string | null) => dueLabel({ payment_date }, today);
  assert.deepEqual(label("2026-12-14"), { text: "1 day overdue", isOverdue: true });
  assert.deepEqual(label("2026-12-05"), { text: "10 days overdue", isOverdue: true });
  assert.deepEqual(label("2026-12-15"), { text: "due today", isOverdue: false });
  assert.deepEqual(label("2026-12-16"), { text: "due tomorrow", isOverdue: false });
  assert.deepEqual(label("2026-12-18"), { text: "due in 3 days", isOverdue: false });
  assert.deepEqual(label(null), { text: "no due date", isOverdue: false });
});

test("receivables are added up for each currency, zloty first", () => {
  const unpaid = unpaidInvoices([
    invoice({ currency: "EUR", left_to_pay: 100, payment_date: "2026-12-01" }),
    invoice({ left_to_pay: 200, payment_date: "2026-12-14" }),
    invoice({ left_to_pay: 300, payment_date: "2026-12-15" }),
    invoice({ left_to_pay: 400, payment_date: "2026-12-22" }),
    invoice({ left_to_pay: 500, payment_date: "2026-12-23" }),
  ]);
  assert.deepEqual(receivables(unpaid, today), [
    {
      currency: "PLN",
      overdue: { amount: 200, count: 1 },
      dueSoon: { amount: 700, count: 2 },
      total: { amount: 1400, count: 4 },
    },
    {
      currency: "EUR",
      overdue: { amount: 100, count: 1 },
      dueSoon: { amount: 0, count: 0 },
      total: { amount: 100, count: 1 },
    },
  ]);
});

test("sales are added up by month, the current one last", () => {
  const sales = monthlySales(
    [
      invoice({ invoice_date: "2026-12-31" }),
      invoice({ invoice_date: "2026-10-01" }),
      invoice({ invoice_date: "2026-10-31", kind: "correction", net_price: -4000, gross_price: -4920 }),
      invoice({ invoice_date: "2026-09-30" }),
      invoice({ invoice_date: "2027-01-01" }),
      invoice({ invoice_date: "2026-11-05", currency: "EUR" }),
    ],
    { today, months: 3, amounts: "net" },
  );
  assert.deepEqual(sales, [
    { currency: "PLN", months: [6000, 0, 10000] },
    { currency: "EUR", months: [0, 10000, 0] },
  ]);
});

test("sales leave out drafts, proformas and advances, which their final invoice includes", () => {
  const invoices = [
    invoice({ status: "paid" }),
    invoice({ status: "draft" }),
    invoice({ kind: "proforma" }),
    invoice({ kind: "advance" }),
    // A margin invoice has no net price.
    invoice({ kind: "margin", net_price: null, gross_price: 700 }),
  ];
  assert.deepEqual(monthlySales(invoices, { today, months: 1, amounts: "net" }), [
    { currency: "PLN", months: [10700] },
  ]);
  assert.deepEqual(monthlySales(invoices, { today, months: 1, amounts: "gross" }), [
    { currency: "PLN", months: [13000] },
  ]);
});

test("progress to a goal, also without one or past it", () => {
  assert.deepEqual(goalProgress(2500, "100,00"), { goal: 10000, fraction: 0.25 });
  assert.deepEqual(goalProgress(15000, "100"), { goal: 10000, fraction: 1.5 });
  assert.deepEqual(goalProgress(-500, "100"), { goal: 10000, fraction: 0 });
  for (const goal of ["", undefined, "0", "a lot"]) assert.equal(goalProgress(2500, goal), null);
});
