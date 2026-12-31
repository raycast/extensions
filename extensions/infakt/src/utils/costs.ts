import { format, subDays } from "date-fns";

import type { Filters } from "@/api/request";
import type { CostDetails, CostObject, CostStatus } from "@/types/cost";
import { matchesSearch } from "@/utils/labels";
import { type WidgetInvoice, receivables } from "@/utils/widgets";

export const costFilterOptions = [
  { value: "all", title: "All" },
  { value: "unpaid", title: "Unpaid" },
  { value: "overdue", title: "Overdue" },
  { value: "not_accounted", title: "Not Accounted" },
  { value: "attention", title: "Needs Attention" },
] as const;

export type CostFilter = (typeof costFilterOptions)[number]["value"];

const byPayment = (...symbols: string[]) => ({ "q[payment_document_statuses_symbol_in][]": symbols });
const byAccounting = (...symbols: string[]) => ({ "q[cost_accounting_document_statuses_symbol_in][]": symbols });

/** The query of the list. inFakt puts costs without the date they are sorted by at the end. */
export function costFilters(filter: CostFilter, today: Date): Filters {
  // Not by the issue date, because a file that was just uploaded has none.
  const newestFirst = { order: "created_at desc" };
  const unpaid = { ...byPayment("unpaid", "partial_payment"), order: "due_date asc" };

  switch (filter) {
    case "unpaid":
      return unpaid;
    case "overdue":
      return { ...unpaid, "q[due_date_lteq]": format(subDays(today, 1), "yyyy-MM-dd") };
    case "not_accounted":
      return { ...byAccounting("cost_not_accounted"), ...newestFirst };
    case "attention":
      return { ...byAccounting("to_clarify", "cost_rejected"), ...newestFirst };
    default:
      return newestFirst;
  }
}

/** Documents inFakt makes by itself have only a description, and uploaded files only a number. */
export function costLabel({
  seller_name,
  description,
  number,
}: Pick<CostObject, "seller_name" | "description" | "number">) {
  return seller_name || description || number || "Unnamed Cost";
}

/** Searches here and not in inFakt, which leaves out the names of uploaded files. */
export function matchesCost(cost: CostObject, searchText: string) {
  return matchesSearch(searchText, [cost.seller_name, cost.seller_tax_code, cost.number, cost.description]);
}

export function costStatus({ statuses }: Pick<CostObject, "statuses">, group: "payment" | "cost_accounting") {
  return statuses.find((status) => status.group === group);
}

const STATUS_LABELS: Record<string, string> = {
  paid: "Paid",
  unpaid: "Unpaid",
  partial_payment: "Partially Paid",
  in_progress: "Payment in Progress",
  payment_not_applicable: "Not Applicable",
  cost_accounted: "Accounted",
  autox_accounted: "Accounted",
  cost_not_accounted: "Not Accounted",
  cost_rejected: "Rejected",
  to_clarify: "To Be Clarified",
  cost_accounting_not_applicable: "Not Applicable",
};

export function statusLabel({ symbol, name }: CostStatus) {
  return STATUS_LABELS[symbol] ?? name;
}

/**
 * Makes Markdown show text from a document as it is. Otherwise it could even load an image from the internet.
 * Backslashes would not do, because Raycast reads \( and \[ as LaTeX.
 */
export function escapeMarkdown(text: string) {
  return (
    text
      // An indented line would become a block of code.
      .replace(/^[ \t]+/gm, "")
      .replace(/[^\p{L}\p{N}\s]/gu, (character) => `&#${character.codePointAt(0)};`)
  );
}

/** `error` is why the cost could not be refreshed, so what is shown may be old or incomplete. */
export function costMarkdown(cost: CostObject & Pick<CostDetails, "notes">, error?: Error) {
  const label = costLabel(cost);
  const { description, notes } = cost;

  return [
    error ? `> This cost could not be refreshed: ${escapeMarkdown(error.message)}` : null,
    `# ${escapeMarkdown(label.replace(/\s+/g, " "))}`,
    description && description !== label ? escapeMarkdown(description) : null,
    notes?.length ? "## Notes" : null,
    // Two spaces keep the line breaks of a note.
    ...(notes ?? []).map(({ content }) => escapeMarkdown(content).replace(/\r?\n/g, "  \n")),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export type CostAction = "pay" | "unpay" | "categorize" | "rename" | "delete";

/** What inFakt lets one do with a cost besides reading it and adding notes. */
export function costActions(cost: Pick<CostObject, "kind" | "statuses">): CostAction[] {
  const isScan = cost.kind === "document_scan";
  const payment = costStatus(cost, "payment")?.symbol ?? "";
  const accounting = costStatus(cost, "cost_accounting")?.symbol ?? "";

  const allowed: Record<CostAction, boolean> = {
    pay: ["unpaid", "partial_payment", "in_progress"].includes(payment),
    unpay: payment === "paid",
    // Later the category belongs to the entry in the books.
    categorize: isScan && ["cost_not_accounted", "to_clarify", "cost_rejected"].includes(accounting),
    rename: isScan,
    // The other kinds are proofs of contributions, which inFakt makes and removes by itself.
    delete: isScan || cost.kind === "cost" || cost.kind === "internal_evidence",
  };

  return (Object.keys(allowed) as CostAction[]).filter((action) => allowed[action]);
}

/** Checks a new file name, without the extension. */
export function fileNameError(name?: string) {
  if (!name?.trim()) return "Enter a name";
  if (/[/\\]/.test(name)) return "The name cannot contain / or \\";
  if (name.length > 251) return "The name can have up to 251 characters";
}

/** Paying a cost in a foreign currency through the API leaves out the exchange differences. */
export function exchangeWarning({ currency }: Pick<CostObject, "currency">) {
  if (!currency || currency === "PLN") return undefined;
  return "Exchange differences will not be settled. To settle them, mark this cost as paid in inFakt.";
}

/** Leaves out corrections that lower a cost. A file without data stays, as it is still something to pay. */
export function unpaidCosts(costs: CostObject[]) {
  return costs.filter(({ gross_price }) => (gross_price ?? 0) >= 0);
}

/** An unpaid cost in the shape the widgets count invoices in. */
const payableOf = ({ uuid, currency, due_date, gross_price }: CostObject): WidgetInvoice => ({
  uuid,
  status: "sent",
  currency: currency ?? undefined,
  payment_date: due_date,
  left_to_pay: gross_price ?? 0,
});

/** The most amounts a widget shows. */
export const MAX_STATS = 12;

const PAYABLES = [
  ["To Pay", "total"],
  ["Overdue", "overdue"],
  ["Due in 7 Days", "dueSoon"],
] as const;

/** What the payables widget shows about unpaid costs. Amounts that may be too high are marked as estimates. */
export function payables(costs: CostObject[], today: Date) {
  // inFakt does not say how much of such a cost was already paid.
  const partlyPaid = costs.filter((cost) => costStatus(cost, "payment")?.symbol === "partial_payment");
  const totalsOfPartlyPaid = receivables(partlyPaid.map(payableOf), today);

  const currencies = receivables(costs.map(payableOf), today);
  // With many currencies only the totals fit, which is better than leaving a currency out.
  const shown = currencies.length * PAYABLES.length > MAX_STATS ? PAYABLES.slice(0, 1) : PAYABLES;

  const stats = currencies.flatMap(({ currency, ...totals }) => {
    const partly = totalsOfPartlyPaid.find((other) => other.currency === currency);

    return shown.map(([title, key]) => {
      const { amount, count } = totals[key];
      const partlyCount = partly?.[key].count ?? 0;
      const tooltip = [
        count === 1 ? "1 cost" : `${count} costs`,
        partlyCount ? `${partlyCount} partially paid and counted in full` : null,
      ]
        .filter(Boolean)
        .join(", ");

      return { title: partlyCount ? `${title} (est.)` : title, currency, amount, tooltip };
    });
  });

  return stats.length ? stats : [{ title: "To Pay", currency: "PLN", amount: 0, tooltip: "0 costs" }];
}
