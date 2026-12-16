import { format } from "date-fns";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  confirmAlert,
  open,
  showInFinder,
  useNavigation,
} from "@raycast/api";

import { ApiInvoice } from "@/api/invoice";
import { ActionsKsef, checkNotInKsef } from "@/components/invoices/ActionsKsef";
import { CreateInvoice } from "@/components/invoices/CreateInvoice";
import { DetailsInvoice } from "@/components/invoices/DetailsInvoice";
import { MailInvoice } from "@/components/invoices/MailInvoice";
import { UpdateInvoice } from "@/components/invoices/UpdateInvoice";
import { Mutate } from "@/hooks/useEntities";
import { InvoiceObject } from "@/types/invoice";
import { openCommand } from "@/utils/commands";
import { invoiceFileName, saveFile } from "@/utils/files";
import { isInKsef, ksefDocumentOf } from "@/utils/ksef";
import { toPriceInput } from "@/utils/money";
import { Shortcuts } from "@/utils/shortcuts";
import { withToast } from "@/utils/toast";

type ActionsInvoiceProps = {
  invoice: InvoiceObject;
  mutateInvoices: Mutate;
};

export function ActionsInvoice({ invoice, mutateInvoices }: ActionsInvoiceProps) {
  const { push } = useNavigation();

  const isLocked = isInKsef(ksefDocumentOf(invoice));

  // Corrections, advances, final and margin invoices have fields this form does not know about.
  const isSupportedByForm = !invoice.kind || invoice.kind === "vat" || invoice.kind === "proforma";
  const isEditable = !isLocked && !invoice.paid_date && isSupportedByForm;

  // Only VAT invoices have a page for the client. The list may not say whether inFakt allows one.
  const isShareable = (!invoice.kind || invoice.kind === "vat") && invoice.extensions?.shares?.available !== false;

  async function editInvoice() {
    if (!(await checkNotInKsef(invoice))) return;

    if (invoice.status === "sent") {
      const isConfirmed = await confirmAlert({
        title: "Edit Sent Invoice",
        message: "This invoice was already sent. Saving changes turns it back into a draft in inFakt.",
        icon: { source: Icon.Pencil, tintColor: Color.Orange },
        primaryAction: { title: "Edit" },
      });
      if (!isConfirmed) return;
    }

    push(<UpdateInvoice invoice={invoice} mutateInvoices={mutateInvoices} />);
  }

  async function setAsPaid(date: Date) {
    await withToast(
      {
        loading: "Setting as paid",
        success: "Successfully set as paid 🎉",
        failure: "Failed to set as paid 😥",
      },
      () => mutateInvoices(ApiInvoice.setAsPaid(invoice, format(date, "yyyy-MM-dd"))),
    );
  }

  async function downloadPdf() {
    if (invoice.status === "draft") {
      const isConfirmed = await confirmAlert({
        title: "Download PDF of a Draft",
        message: "inFakt marks an invoice as printed when its PDF is downloaded, so it will no longer be a draft.",
        icon: { source: Icon.Download, tintColor: Color.Orange },
        primaryAction: { title: "Download" },
      });
      if (!isConfirmed) return;
    }

    await withToast(
      {
        loading: "Downloading PDF",
        success: "Saved PDF to Downloads",
        failure: "Failed to download PDF 😥",
      },
      async () => {
        // Through the list, because the download changes the status of the invoice.
        const pdf: Buffer = await mutateInvoices(ApiInvoice.downloadPdf(invoice));
        return saveFile(join(homedir(), "Downloads"), invoiceFileName(invoice), pdf);
      },
      (file) => ({
        primaryAction: { title: "Open PDF", onAction: () => open(file) },
        secondaryAction: { title: "Show in Finder", onAction: () => showInFinder(file) },
      }),
    );
  }

  async function copyClientLink() {
    await withToast(
      {
        loading: "Preparing client link",
        success: "Copied client link",
        failure: "Failed to get client link 😥",
      },
      async () => {
        const link = await ApiInvoice.shareLink(invoice, format(new Date(), "yyyy-MM-dd"));
        await Clipboard.copy(link.share_link);
        return link;
      },
      ({ expiration_date }) => ({ message: expiration_date ? `Valid until ${expiration_date}` : undefined }),
    );
  }

  async function deleteInvoice() {
    if (!(await checkNotInKsef(invoice))) return;

    const isConfirmed = await confirmAlert({
      title: "Delete Invoice",
      message: "Are you sure you want to delete this invoice?",
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!isConfirmed) return;

    await withToast(
      {
        loading: "Deleting invoice",
        success: "Successfully deleted invoice 🎉",
        failure: "Failed to delete invoice 😥",
      },
      () => mutateInvoices(ApiInvoice.delete(invoice)),
    );
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Push
          title="Show Details"
          icon={Icon.AppWindowSidebarRight}
          target={
            <DetailsInvoice
              invoice={invoice}
              mutateInvoices={mutateInvoices}
              navigationTitle={invoice.number ?? "No Invoice Number"}
            />
          }
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.Push
          title="Send Via Mail"
          icon={Icon.Envelope}
          shortcut={Shortcuts.SendMail}
          target={<MailInvoice invoice={invoice} mutateInvoices={mutateInvoices} />}
        />
        {/* inFakt does not mark a proforma as paid, only the invoice issued for it. */}
        {!invoice.paid_date && invoice.kind !== "proforma" ? (
          <Action.PickDate
            title="Set as Paid…"
            icon={Icon.BankNote}
            type={Action.PickDate.Type.Date}
            shortcut={Shortcuts.SetAsPaid}
            onChange={(date) => setAsPaid(date ?? new Date())}
          />
        ) : null}
        <Action
          title="Download PDF"
          icon={Icon.Download}
          shortcut={Keyboard.Shortcut.Common.Save}
          onAction={downloadPdf}
        />
      </ActionPanel.Section>
      <ActionsKsef invoice={invoice} mutateInvoices={mutateInvoices} />
      <ActionPanel.Section>
        {isShareable ? (
          <Action
            title="Copy Client Link"
            icon={Icon.Link}
            shortcut={Shortcuts.CopyClientLink}
            onAction={copyClientLink}
          />
        ) : null}
        <Action.CopyToClipboard
          title="Copy Invoice Number"
          content={invoice.number ?? "No Invoice Number"}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action.CopyToClipboard title="Copy Invoice ID" content={invoice.id} shortcut={Shortcuts.CopyId} />
        <Action.CopyToClipboard
          title="Copy Invoice Gross Price"
          content={toPriceInput(invoice.gross_price ?? 0)}
          shortcut={Shortcuts.CopyDetail}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Create Invoice"
          icon={Icon.NewDocument}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => openCommand("create_invoice")}
        />
        {isSupportedByForm ? (
          <Action.Push
            title="Issue Similar Invoice"
            icon={Icon.CopyClipboard}
            shortcut={Keyboard.Shortcut.Common.Duplicate}
            target={<CreateInvoice similarTo={{ invoice, mutateInvoices }} />}
          />
        ) : null}
        {isEditable ? (
          <Action
            title="Edit Invoice"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            onAction={editInvoice}
          />
        ) : null}
        {isLocked ? null : (
          <Action
            title="Delete Invoice"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={deleteInvoice}
          />
        )}
      </ActionPanel.Section>
    </ActionPanel>
  );
}
