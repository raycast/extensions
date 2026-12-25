import { Color, Icon } from "@raycast/api";
import type { InvoiceStatus } from "../api/paymos";

export function invoiceStatusColor(status: InvoiceStatus): Color {
  switch (status) {
    case "paid":
    case "paid_over":
      return Color.Green;
    case "confirming":
      return Color.Blue;
    case "awaiting_client":
    case "awaiting_payment":
      return Color.Yellow;
    case "underpaid_waiting":
    case "underpaid":
      return Color.Orange;
    case "expired":
    case "cancelled":
      return Color.Red;
    default:
      return Color.SecondaryText;
  }
}

export function invoiceStatusIcon(status: InvoiceStatus): { source: Icon; tintColor: Color } {
  const color = invoiceStatusColor(status);
  switch (status) {
    case "paid":
    case "paid_over":
      return { source: Icon.CheckCircle, tintColor: color };
    case "confirming":
      return { source: Icon.Clock, tintColor: color };
    case "awaiting_client":
    case "awaiting_payment":
      return { source: Icon.Hourglass, tintColor: color };
    case "underpaid_waiting":
    case "underpaid":
      return { source: Icon.ExclamationMark, tintColor: color };
    case "expired":
    case "cancelled":
      return { source: Icon.XMarkCircle, tintColor: color };
    default:
      return { source: Icon.Document, tintColor: color };
  }
}

export function formatInvoiceStatusLabel(status: InvoiceStatus): string {
  return status
    .split("_")
    .map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : part))
    .join(" ");
}
