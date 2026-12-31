import { CostObject } from "@/types/cost";
import { InvoiceObject } from "@/types/invoice";

/** What a widget passes to the `search_invoices` command to open a single invoice. */
export type InvoiceLaunchContext = {
  invoice?: Pick<InvoiceObject, "uuid" | "number">;
};

/** What a widget passes to the `search_costs` command to open a single cost. */
export type CostLaunchContext = {
  cost?: Pick<CostObject, "uuid">;
};
