// Pure helpers for the Root Search widgets. Type-only imports, so `node scripts/check-widgets.ts` can run them without Raycast.
import type { BankAccount, Invoice, Timeslip } from "../types";

const DAY_MS = 86_400_000;

/** Whole days from today (local time) to a YYYY-MM-DD date. Negative once it has passed. */
export function daysUntil(dateString: string, today: Date = new Date()): number {
  const [year, month, day] = dateString.split("-").map(Number);
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(year, month - 1, day) - start) / DAY_MS);
}

export function relativeDue(days: number): string {
  if (days < -1) return `${-days} days overdue`;
  if (days === -1) return "1 day overdue";
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

/** Compact form for row accessories, which never shrink: "194d" (shown red with a warning icon when overdue), "Today", "20d". */
export function shortDue(days: number): string {
  if (days < 0) return `${-days}d`;
  if (days === 0) return "Today";
  return `${days}d`;
}

/** A short title for a tax timeline item, so narrow cards keep it readable. */
export function taxTitle(description: string, nature: string): string {
  // Generic natures ("Payment Due") need the description to say what's due; specific ones ("PAYE/NI Payment Due") say it themselves.
  const title = /^(Payment|Submission) Due$/.test(nature) ? description : nature.replace(/ Due$/, "");
  return title.replace(", year ending", "").replace(/\*$/, "").trim();
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Money without pence, for widget numbers: "£4,211". */
export function formatWhole(currency: string, amount: number): string {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/** Counts every unpaid invoice, but only sums values in the company currency. The rest are counted in `foreignCount`. */
export function invoiceTotals(invoices: Invoice[], currency: string, today: Date = new Date()) {
  const totals = { owedValue: 0, owedCount: 0, overdueValue: 0, overdueCount: 0, foreignCount: 0 };
  for (const invoice of invoices) {
    const due = Number(invoice.due_value);
    if (!(due > 0)) continue;
    const isOverdue = daysUntil(invoice.due_on, today) < 0;
    totals.owedCount++;
    if (isOverdue) totals.overdueCount++;
    if (invoice.currency !== currency) {
      totals.foreignCount++;
      continue;
    }
    totals.owedValue += due;
    if (isOverdue) totals.overdueValue += due;
  }
  return totals;
}

/** Hours and value of billable time not yet invoiced on active projects. Needs nested timeslips. Day rates use the project's hours per day. */
export function unbilledTotals(timeslips: Timeslip[], currency: string) {
  let hours = 0;
  let value = 0;
  let foreignCount = 0;
  for (const slip of timeslips) {
    if (typeof slip.task === "string" || typeof slip.project === "string") continue;
    // Time on finished or non-billable projects is never going to be invoiced, so it isn't counted.
    if (!slip.task.is_billable || !slip.project.is_billable || slip.project.status !== "Active") continue;
    // Rates on projects in other currencies can't be added to the company-currency total, so they're counted but not summed.
    if (slip.project.currency !== currency) {
      foreignCount++;
      continue;
    }
    const slipHours = Number(slip.hours) || 0;
    const rate = Number(slip.task.billing_rate) || 0;
    const hoursPerDay = Number(slip.project.hours_per_day) || 8;
    hours += slipHours;
    value += slip.task.billing_period === "day" ? (slipHours / hoursPerDay) * rate : slipHours * rate;
  }
  return { hours, value, foreignCount };
}

/** Accounts counted as "in the bank": active, business, not credit cards, in the company currency. */
export function bankAccountsInBalance(accounts: BankAccount[], currency: string): BankAccount[] {
  return accounts.filter(
    (a) => a.status === "active" && !a.is_personal && a.type !== "CreditCardAccount" && a.currency === currency,
  );
}

export function transactionsToExplain(accounts: BankAccount[]): number {
  return accounts.reduce(
    (sum, a) => sum + (a.unexplained_transaction_count ?? 0) + (a.marked_for_review_count ?? 0),
    0,
  );
}

export interface RecentTask {
  taskUrl: string;
  projectUrl: string;
  taskName: string;
  projectName: string;
  clientName: string;
  /** The task's latest timeslip. Starting a timer resumes it when it's dated today, checked at press time, not load time. */
  latest: { url: string; datedOn: string };
}

/** Distinct active tasks from nested timeslips, most recently used first. */
export function recentTasks(timeslips: Timeslip[], limit = 10): RecentTask[] {
  const byTask = new Map<string, RecentTask>();
  const sorted = [...timeslips].sort((a, b) => b.dated_on.localeCompare(a.dated_on));
  for (const slip of sorted) {
    if (typeof slip.task === "string" || typeof slip.project === "string") continue;
    if (slip.task.status !== "Active") continue;
    if (byTask.has(slip.task.url) || byTask.size === limit) continue;
    byTask.set(slip.task.url, {
      taskUrl: slip.task.url,
      projectUrl: slip.project.url,
      taskName: slip.task.name,
      projectName: slip.project.name,
      clientName: slip.project.contact_name,
      latest: { url: slip.url, datedOn: slip.dated_on },
    });
  }
  return [...byTask.values()];
}
