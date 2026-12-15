import { Action, ActionPanel, Alert, Clipboard, Color, Icon, Toast, confirmAlert, showToast } from "@raycast/api";

import { ApiKsef } from "@/api/ksef";
import { Mutate } from "@/hooks/useEntities";
import { InvoiceObject } from "@/types/invoice";
import { KsefDocument } from "@/types/ksef";
import { formatPrice } from "@/utils/formatters";
import { isInKsef, isKsefKind, ksefDocumentOf, ksefLabel } from "@/utils/ksef";
import { invoiceClientLabel } from "@/utils/labels";
import { Shortcuts } from "@/utils/shortcuts";
import { withToast } from "@/utils/toast";

const copyNumber = (number: string) => ({
  title: "Copy KSeF Number",
  onAction: () => Clipboard.copy(number),
});

/**
 * Asks inFakt whether the invoice is in KSeF and shows a message when it is. The list does not say so
 * for the first minutes after sending. Returns undefined when the invoice must be left alone.
 */
export async function checkNotInKsef(invoice: InvoiceObject): Promise<{ refusal?: KsefDocument } | undefined> {
  if (!isKsefKind(invoice)) return {};

  const toast = await showToast({ style: Toast.Style.Animated, title: "Checking KSeF status" });
  try {
    const document = await ApiKsef.status(invoice);
    if (!isInKsef(document)) {
      await toast.hide();
      return { refusal: document ?? undefined };
    }
    toast.title = "Invoice was already sent to KSeF";
    toast.message = "It can only be changed with a correction";
  } catch (error) {
    toast.title = "Failed to check KSeF status 😥";
    toast.message = error instanceof Error ? error.message : undefined;
  }
  toast.style = Toast.Style.Failure;
}

type ActionsKsefProps = {
  invoice: InvoiceObject;
  mutateInvoices: Mutate;
};

export function ActionsKsef({ invoice, mutateInvoices }: ActionsKsefProps) {
  if (!isKsefKind(invoice)) return null;

  const document = ksefDocumentOf(invoice);

  async function sendToKsef() {
    const check = await checkNotInKsef(invoice);
    if (!check) return;

    const summary = [
      invoice.number ?? "No Invoice Number",
      invoiceClientLabel(invoice),
      formatPrice(invoice.gross_price ?? 0, invoice.currency),
    ].join(" · ");
    const refusal = check.refusal && `KSeF refused it before: ${check.refusal.status_description ?? "no reason given"}`;

    const isConfirmed = await confirmAlert({
      title: "Send Invoice to KSeF",
      message: [
        summary,
        refusal,
        "This cannot be undone. An invoice in KSeF cannot be edited or deleted, only corrected.",
      ]
        .filter(Boolean)
        .join("\n\n"),
      icon: { source: Icon.Upload, tintColor: Color.Orange },
      primaryAction: { title: "Send to KSeF", style: Alert.ActionStyle.Destructive },
    });
    if (!isConfirmed) return;

    await withToast(
      {
        loading: "Sending to KSeF",
        success: "Sent to KSeF",
        failure: "Failed to send to KSeF 😥",
      },
      () => mutateInvoices(ApiKsef.send(invoice)),
      () => ({ message: "The KSeF number usually arrives within a few minutes" }),
    );
  }

  async function checkStatus() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Checking KSeF status" });
    try {
      // Without an active integration inFakt has no status to give, but the invoice may have its number.
      const current: KsefDocument | null = (await mutateInvoices(ApiKsef.status(invoice))) ?? document;
      const isRefused = current && !isInKsef(current);
      toast.style = isRefused ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = current ? ksefLabel(current) : "Not sent to KSeF";
      toast.message = current?.ksef_number ?? current?.status_description ?? undefined;
      if (current?.ksef_number) toast.primaryAction = copyNumber(current.ksef_number);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to check KSeF status 😥";
      toast.message = error instanceof Error ? error.message : undefined;
    }
  }

  return (
    <ActionPanel.Section title="KSeF">
      {isInKsef(document) ? null : (
        <Action
          title="Send to KSeF…"
          icon={Icon.Upload}
          style={Action.Style.Destructive}
          shortcut={Shortcuts.SendToKsef}
          onAction={sendToKsef}
        />
      )}
      <Action title="Check KSeF Status" icon={Icon.MagnifyingGlass} onAction={checkStatus} />
      {document?.ksef_number ? (
        <Action.CopyToClipboard title="Copy KSeF Number" content={document.ksef_number} />
      ) : null}
    </ActionPanel.Section>
  );
}
