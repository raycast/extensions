// Run with `npm run check` (Node strips the types).
import assert from "node:assert/strict";
import {
  daysUntil,
  relativeDue,
  shortDue,
  taxTitle,
  plural,
  formatWhole,
  invoiceTotals,
  unbilledTotals,
  bankAccountsInBalance,
  transactionsToExplain,
  recentTasks,
} from "../src/utils/widgets.ts";

const today = new Date(2026, 11, 10); // 10 Dec 2026, local time

assert.equal(daysUntil("2026-12-10", today), 0);
assert.equal(daysUntil("2026-12-22", today), 12);
assert.equal(daysUntil("2026-11-28", today), -12);
assert.equal(daysUntil("2027-03-28", today), 108); // across the clocks changing

assert.equal(relativeDue(-12), "12 days overdue");
assert.equal(relativeDue(-1), "1 day overdue");
assert.equal(relativeDue(0), "Today");
assert.equal(relativeDue(1), "Tomorrow");
assert.equal(relativeDue(5), "In 5 days");

assert.equal(shortDue(-194), "194d");
assert.equal(shortDue(0), "Today");
assert.equal(shortDue(20), "20d");

assert.equal(taxTitle("Nov 26 Payslip for Stephen Edson", "PAYE/NI Payment Due"), "PAYE/NI Payment");
assert.equal(taxTitle("Corporation Tax, year ending 31 Dec 25", "Submission Due"), "Corporation Tax 31 Dec 25");
assert.equal(taxTitle("VAT Return 12 26*", "Payment Due"), "VAT Return 12 26");
assert.equal(taxTitle("Accounting Period Ending 31 Dec 26", "Companies House Accounts Due"), "Companies House Accounts");

assert.equal(plural(1, "invoice"), "1 invoice");
assert.equal(plural(3, "invoice"), "3 invoices");
assert.equal(formatWhole("GBP", 4210.6), "£4,211");

const invoice = (due_value: string, due_on: string, currency = "GBP") => ({ due_value, due_on, currency }) as never;
assert.deepEqual(
  invoiceTotals(
    [
      invoice("1000", "2026-11-01"), // overdue
      invoice("500", "2026-12-20"), // open
      invoice("0", "2026-11-01"), // already paid
      invoice("300", "2026-11-01", "USD"), // overdue, other currency
    ],
    "GBP",
    today,
  ),
  { owedValue: 1500, owedCount: 3, overdueValue: 1000, overdueCount: 2, foreignCount: 1 },
);

const slip = (hours: string, task: object, project: object = { hours_per_day: "7.5" }) =>
  ({ hours, task: { is_billable: true, ...task }, project: { is_billable: true, status: "Active", ...project } }) as never;
assert.deepEqual(
  unbilledTotals([
    slip("2", { billing_rate: "60", billing_period: "hour" }), // £120
    slip("3.75", { billing_rate: "450", billing_period: "day" }), // half a 7.5h day: £225
    slip("4", { billing_rate: "400", billing_period: "day" }, {}), // half a default 8h day: £200
    slip("5", { is_billable: false, billing_rate: "60", billing_period: "hour" }), // task not billable
    slip("6", { billing_rate: "60", billing_period: "hour" }, { is_billable: false }), // project not billable
    slip("7", { billing_rate: "60", billing_period: "hour" }, { status: "Completed" }), // project finished
  ]),
  { hours: 9.75, value: 545 },
);

const account = (fields: object) =>
  ({ status: "active", is_personal: false, type: "StandardBankAccount", currency: "GBP", ...fields }) as never;
assert.deepEqual(
  bankAccountsInBalance(
    [
      account({ name: "Current" }),
      account({ name: "Card", type: "CreditCardAccount" }),
      account({ name: "Personal", is_personal: true }),
      account({ name: "Euro", currency: "EUR" }),
      account({ name: "Hidden", status: "hidden" }),
    ],
    "GBP",
  ).map((a: { name: string }) => a.name),
  ["Current"],
);
assert.equal(
  transactionsToExplain([
    account({ unexplained_transaction_count: 1, marked_for_review_count: 7 }),
    account({ marked_for_review_count: 11 }),
    account({}),
  ]),
  19,
);

const timeslip = (url: string, dated_on: string, taskUrl: string, taskStatus = "Active") =>
  ({
    url,
    dated_on,
    task: { url: taskUrl, name: `Task ${taskUrl}`, status: taskStatus },
    project: { url: "p1", name: "Project", contact_name: "Client" },
  }) as never;
assert.deepEqual(
  recentTasks([
    timeslip("s2", "2026-12-09", "t2"),
    timeslip("s3", "2026-12-10", "t1"),
    timeslip("s1", "2026-12-08", "t1"),
    timeslip("s0", "2026-12-07", "t3", "Completed"),
  ]),
  [
    { taskUrl: "t1", projectUrl: "p1", taskName: "Task t1", projectName: "Project", clientName: "Client", latest: { url: "s3", datedOn: "2026-12-10" } },
    { taskUrl: "t2", projectUrl: "p1", taskName: "Task t2", projectName: "Project", clientName: "Client", latest: { url: "s2", datedOn: "2026-12-09" } },
  ],
);

console.log("widgets: all checks passed");
