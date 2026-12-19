import { format, startOfToday } from "date-fns";

import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  confirmAlert,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";

import { ApiInvoice } from "@/api/invoice";
import { ActionsWidget } from "@/components/widgets/ActionsWidget";
import { useUnpaidInvoices } from "@/hooks/useUnpaidInvoices";
import { InvoiceObject } from "@/types/invoice";
import { InvoiceLaunchContext } from "@/types/widget";
import { formatPrice } from "@/utils/formatters";
import { invoiceClientLabel } from "@/utils/labels";
import { withToast } from "@/utils/toast";
import { amountDue, dueLabel } from "@/utils/widgets";

// The most a widget can show.
const MAX_ITEMS = 12;
// Raycast stops an action of a widget after 30 seconds.
const TASK_TIMEOUT = 15_000;

export default function UnpaidInvoices() {
  const { show, layout } = getPreferenceValues<Preferences.Widgets.UnpaidInvoices>();
  const { unpaidInvoicesData, invoicesIsLoading, invoicesError, invoicesMutate, reloadInvoices } = useUnpaidInvoices();

  const today = startOfToday();
  const items = unpaidInvoicesData
    .map((invoice) => ({ invoice, due: dueLabel(invoice, today) }))
    .filter(({ due }) => show !== "overdue" || due.isOverdue)
    .slice(0, MAX_ITEMS);

  async function setAsPaid(invoice: InvoiceObject) {
    const isConfirmed = await confirmAlert({
      title: "Set as Paid Today",
      message: `Invoice ${invoice.number ?? ""} for ${invoiceClientLabel(invoice)} will be marked as paid today.`,
      icon: { source: Icon.BankNote, tintColor: Color.Green },
      primaryAction: { title: "Set as Paid" },
    });
    if (!isConfirmed) return;

    await withToast(
      {
        loading: "Setting as paid",
        success: "Successfully set as paid 🎉",
        failure: "Failed to set as paid 😥",
      },
      () => invoicesMutate(ApiInvoice.setAsPaid(invoice, format(new Date(), "yyyy-MM-dd"), { timeout: TASK_TIMEOUT })),
    );
  }

  return (
    <Widget.List isLoading={invoicesIsLoading} layout={layout} actions={<ActionsWidget onReload={reloadInvoices} />}>
      {invoicesError ? (
        <Widget.EmptyState title="Couldn't load invoices" subtitle={invoicesError.message} />
      ) : (
        <Widget.EmptyState title={show === "overdue" ? "No overdue invoices" : "All invoices are paid"} />
      )}

      {(invoicesError ? [] : items).map(({ invoice, due }) => (
        <Widget.List.Item
          key={invoice.uuid}
          id={invoice.uuid}
          title={invoiceClientLabel(invoice)}
          subtitle={invoice.number ?? undefined}
          icon={{
            value: {
              source: due.isOverdue ? Icon.ExclamationMark : Icon.Clock,
              tintColor: due.isOverdue ? Color.Red : Color.Orange,
            },
            tooltip: due.text,
          }}
          accessories={[
            {
              text: {
                value: formatPrice(amountDue(invoice), invoice.currency),
                color: due.isOverdue ? Color.Red : undefined,
              },
              tooltip: due.text,
            },
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Show Invoice"
                icon={Icon.AppWindowSidebarRight}
                onAction={() =>
                  launchCommand({
                    name: "search_invoices",
                    type: LaunchType.UserInitiated,
                    context: {
                      invoice: { uuid: invoice.uuid, number: invoice.number },
                    } satisfies InvoiceLaunchContext,
                  })
                }
              />
              <Action title="Set as Paid Today" icon={Icon.BankNote} onAction={() => setAsPaid(invoice)} />
              <Action.CopyToClipboard title="Copy Invoice Number" content={invoice.number ?? ""} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
