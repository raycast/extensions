import type { BankAccountObject } from "@/types/bank_account";
import type { ClientObject } from "@/types/client";
import type { InvoiceObject } from "@/types/invoice";

type ClientName = Partial<Pick<ClientObject, "company_name" | "first_name" | "last_name" | "nip">>;

export function clientLabel({ company_name, first_name, last_name, nip }: ClientName) {
  if (company_name) return nip ? `${company_name} [${nip}]` : company_name;
  return [first_name, last_name].filter(Boolean).join(" ") || "Unnamed Client";
}

export function bankAccountLabel({ bank_name, custom_name }: Pick<BankAccountObject, "bank_name" | "custom_name">) {
  return custom_name ? `${bank_name} – ${custom_name}` : bank_name;
}

export function matchesSearch(searchText: string, fields: (string | null | undefined)[]) {
  const query = searchText.trim().toLowerCase();
  return !query || fields.some((field) => field?.toLowerCase().includes(query));
}

export type Option = { value: string; title: string };

/**
 * Keeps the selected value on a dropdown's list until the list has loaded. Without its item,
 * the dropdown could switch to another one and change the document being edited.
 */
export function withCurrentOption(options: Option[], current: Option): Option[] {
  if (!current.value || options.some((option) => option.value === current.value)) return options;
  return [current, ...options];
}

type InvoiceClientName = Partial<Pick<InvoiceObject, "client_company_name" | "client_first_name" | "client_last_name">>;

export function invoiceClientLabel(invoice: InvoiceClientName) {
  return clientLabel({
    company_name: invoice.client_company_name ?? "",
    first_name: invoice.client_first_name,
    last_name: invoice.client_last_name,
  });
}
