import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useMemo, useRef, useState } from "react";
import {
  PAYMOS_INVOICE_STATUSES,
  PaymosClient,
  detectKeyInfo,
  formatUnixTimestampIso,
  isCancellableInvoiceStatus,
  type InvoiceListItem,
  type InvoiceStatus,
} from "./api/paymos";
import { formatInvoiceStatusLabel, invoiceStatusColor, invoiceStatusIcon } from "./utils/invoice-status";

const DEFAULT_PAGE_LIMIT = 25;

function InvoiceDetailScreen({
  invoiceId,
  client,
  onMutated,
}: {
  invoiceId: string;
  client: PaymosClient;
  onMutated: () => void;
}) {
  const abortable = useRef<AbortController | null>(null);
  const {
    data: invoice,
    isLoading,
    error,
    revalidate,
  } = usePromise(async (id: string) => client.getInvoice(id, { signal: abortable.current?.signal }), [invoiceId], {
    abortable,
    failureToastOptions: {
      title: "Failed to load invoice",
    },
  });

  async function handleCancel() {
    if (!invoice || !isCancellableInvoiceStatus(invoice.status)) return;
    const confirmed = await confirmAlert({
      title: "Cancel Invoice?",
      message: `Cancel ${invoice.invoice_id} (${invoice.order.amount} ${invoice.order.currency})? Only invoices in awaiting_client can be cancelled.`,
      primaryAction: {
        title: "Cancel Invoice",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Cancelling invoice...",
    });
    try {
      const updated = await client.cancelInvoice(invoice.invoice_id, "Cancelled from Raycast");
      toast.style = Toast.Style.Success;
      toast.title = "Invoice cancelled";
      toast.message = updated.invoice_id;
      onMutated();
      void revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Unable to cancel invoice" });
    }
  }

  if (error && !invoice) {
    return (
      <Detail
        markdown={`# Failed to Load Invoice\n\n\`${invoiceId}\`\n\n${error.message}`}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    );
  }

  if (!invoice) {
    return <Detail isLoading={isLoading} markdown={`Loading invoice \`${invoiceId}\`...`} />;
  }

  const lines = [
    `# Invoice \`${invoice.invoice_id}\``,
    "",
    `- **Checkout URL:** [${invoice.payment_url}](${invoice.payment_url})`,
    `- **Order Amount:** \`${invoice.order.amount} ${invoice.order.currency}\``,
    `- **External Order ID:** \`${invoice.order.external_id}\``,
    `- **Project ID:** \`${invoice.project_id}\``,
  ];

  if (invoice.order.client_id) {
    lines.push(`- **Client ID:** \`${invoice.order.client_id}\``);
  }

  if (invoice.payment) {
    lines.push(
      "",
      "## Payment Details",
      `- **Asset / Network:** \`${invoice.payment.currency}\` on \`${invoice.payment.network}\``,
      `- **Expected:** \`${invoice.payment.expected} ${invoice.payment.currency}\``,
    );
    if (invoice.payment.address) {
      lines.push(`- **Deposit Address:** \`${invoice.payment.address}\``);
    }
    if (invoice.payment.paid) {
      lines.push(`- **Paid:** \`${invoice.payment.paid} ${invoice.payment.currency}\``);
    }
    if (invoice.payment.remaining) {
      lines.push(`- **Remaining:** \`${invoice.payment.remaining} ${invoice.payment.currency}\``);
    }
    if (invoice.payment.fee) {
      lines.push(`- **Fee:** \`${invoice.payment.fee} ${invoice.payment.currency}\``);
    }
    if (invoice.payment.net) {
      lines.push(`- **Net Credited:** \`${invoice.payment.net} ${invoice.payment.currency}\``);
    }
    if (invoice.payment.transfers && invoice.payment.transfers.length > 0) {
      lines.push("", "## On-Chain Transfers");
      for (const transfer of invoice.payment.transfers) {
        const hashDisplay = transfer.explorer_url
          ? `[${transfer.tx_hash}](${transfer.explorer_url})`
          : `\`${transfer.tx_hash}\``;
        lines.push(`- \`${transfer.amount}\` (${transfer.status}) — ${hashDisplay}`);
      }
    }
  }

  const createdDisplay = formatUnixTimestampIso(invoice.created_at) ?? String(invoice.created_at);
  const expiresDisplay =
    invoice.expires_at !== undefined
      ? (formatUnixTimestampIso(invoice.expires_at) ?? String(invoice.expires_at))
      : undefined;
  const completedDisplay =
    invoice.completed_at !== undefined
      ? (formatUnixTimestampIso(invoice.completed_at) ?? String(invoice.completed_at))
      : undefined;

  return (
    <Detail
      isLoading={isLoading}
      markdown={lines.join("\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Invoice ID" text={invoice.invoice_id} />
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item
              text={formatInvoiceStatusLabel(invoice.status)}
              color={invoiceStatusColor(invoice.status)}
            />
            <Detail.Metadata.TagList.Item
              text={invoice.is_test ? "Sandbox" : "Production"}
              color={invoice.is_test ? Color.Orange : Color.Green}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Amount" text={`${invoice.order.amount} ${invoice.order.currency}`} />
          <Detail.Metadata.Label
            title="Network"
            text={invoice.payment?.network ?? invoice.order.network ?? "Not selected yet"}
          />
          <Detail.Metadata.Label title="Created (UTC)" text={createdDisplay} />
          {expiresDisplay && <Detail.Metadata.Label title="Expires (UTC)" text={expiresDisplay} />}
          {completedDisplay && <Detail.Metadata.Label title="Completed (UTC)" text={completedDisplay} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="Hosted Checkout" target={invoice.payment_url} text={invoice.payment_url} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Payment URL" content={invoice.payment_url} icon={Icon.Link} />
          <Action.OpenInBrowser title="Open Checkout Page" url={invoice.payment_url} />
          {invoice.payment?.address && (
            <Action.CopyToClipboard title="Copy Deposit Address" content={invoice.payment.address} />
          )}
          <Action.CopyToClipboard title="Copy Invoice ID" content={invoice.invoice_id} />
          {isCancellableInvoiceStatus(invoice.status) && (
            <Action
              title="Cancel Invoice"
              icon={Icon.XMarkCircle}
              style={Action.Style.Destructive}
              onAction={() => void handleCancel()}
            />
          )}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => void revalidate()}
          />
        </ActionPanel>
      }
    />
  );
}

export default function ListInvoicesCommand() {
  const preferences = getPreferenceValues<Preferences>();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const abortable = useRef<AbortController | null>(null);

  const apiKey = preferences.apiKey?.trim() ?? "";
  const apiSecret = preferences.apiSecret?.trim() ?? "";
  const projectId = preferences.projectId?.trim() || undefined;
  const keyInfo = detectKeyInfo(apiKey);

  const client = useMemo(() => {
    if (!apiKey || !apiSecret) return null;
    try {
      return new PaymosClient({ apiKey, apiSecret });
    } catch {
      return null;
    }
  }, [apiKey, apiSecret]);

  const {
    data: invoices = [],
    isLoading,
    error,
    pagination,
    revalidate,
  } = usePromise(
    (_key: string, _secret: string, activeProjectId: string | undefined, status: string) =>
      async (options: { page: number; cursor?: string }) => {
        if (!client) {
          return { data: [] as InvoiceListItem[], hasMore: false, cursor: undefined };
        }
        if (options.page > 0 && !options.cursor) {
          return { data: [] as InvoiceListItem[], hasMore: false, cursor: undefined };
        }
        const page = await client.listInvoices(
          {
            project_id: activeProjectId,
            limit: DEFAULT_PAGE_LIMIT,
            cursor: options.cursor,
            status: status === "all" ? undefined : [status as InvoiceStatus],
          },
          { signal: abortable.current?.signal },
        );
        const nextCursor = page.next_cursor && page.next_cursor !== options.cursor ? page.next_cursor : undefined;
        return {
          data: page.items,
          hasMore: Boolean(nextCursor),
          cursor: nextCursor,
        };
      },
    [apiKey, apiSecret, projectId, statusFilter],
    {
      execute: Boolean(client),
      abortable,
      failureToastOptions: {
        title: "Failed to load invoices",
      },
    },
  );

  async function handleCopyPaymentUrl(item: InvoiceListItem) {
    if (!client) return;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Fetching payment URL...",
    });
    try {
      const detail = await client.getInvoice(item.invoice_id);
      await Clipboard.copy(detail.payment_url);
      toast.style = Toast.Style.Success;
      toast.title = "Payment URL copied";
      toast.message = detail.payment_url;
    } catch (err) {
      await showFailureToast(err, { title: "Failed to fetch payment URL" });
    }
  }

  async function handleOpenCheckout(item: InvoiceListItem) {
    if (!client) return;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Opening checkout...",
    });
    try {
      const detail = await client.getInvoice(item.invoice_id);
      await open(detail.payment_url);
      await toast.hide();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to open checkout" });
    }
  }

  async function handleCancelInvoice(item: InvoiceListItem) {
    if (!client || !isCancellableInvoiceStatus(item.status)) return;
    const confirmed = await confirmAlert({
      title: "Cancel Invoice?",
      message: `Cancel ${item.invoice_id} (${item.amount} ${item.currency}, order ${item.external_order_id})?`,
      primaryAction: {
        title: "Cancel Invoice",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Cancelling invoice...",
    });
    try {
      await client.cancelInvoice(item.invoice_id, "Cancelled from Raycast");
      toast.style = Toast.Style.Success;
      toast.title = "Invoice cancelled";
      toast.message = item.invoice_id;
      void revalidate();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to cancel invoice" });
    }
  }

  const sectionTitle =
    keyInfo.environment === "sandbox"
      ? "Invoices · Sandbox"
      : keyInfo.environment === "production"
        ? "Invoices · Production"
        : "Invoices";

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Filter loaded invoices by ID, order ID, asset, or status..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Status" value={statusFilter} onChange={setStatusFilter}>
          <List.Dropdown.Item title="All Statuses" value="all" />
          <List.Dropdown.Section title="Invoice Status">
            {PAYMOS_INVOICE_STATUSES.map((status) => (
              <List.Dropdown.Item key={status} title={formatInvoiceStatusLabel(status)} value={status} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {!client ? (
        <List.EmptyView
          icon={Icon.Key}
          title="Paymos API Credentials Required"
          description="Configure your Payment API key (pk_test_* / pk_live_*) and secret in Extension Preferences."
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : error && !isLoading ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load Invoices"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : invoices.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Receipt}
          title="No Invoices Found"
          description={`No invoices matched project ${projectId || "(all projects)"}.`}
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : invoices.length > 0 ? (
        <List.Section title={sectionTitle} subtitle={`${invoices.length}`}>
          {invoices.map((item) => {
            const accessories: List.Item.Accessory[] = [];
            if (item.is_test) {
              accessories.push({
                tag: { value: "Sandbox", color: Color.Orange },
              });
            }
            if (item.network) {
              accessories.push({ tag: item.network });
            }
            accessories.push({
              tag: {
                value: formatInvoiceStatusLabel(item.status),
                color: invoiceStatusColor(item.status),
              },
            });
            const createdIso = formatUnixTimestampIso(item.created_at);
            if (createdIso) {
              accessories.push({
                date: new Date(item.created_at * 1000),
                tooltip: `Created ${createdIso}`,
              });
            } else {
              accessories.push({
                text: String(item.created_at),
              });
            }

            return (
              <List.Item
                key={item.invoice_id}
                icon={invoiceStatusIcon(item.status)}
                title={`${item.amount} ${item.currency}`}
                subtitle={`${item.external_order_id} · ${item.invoice_id}`}
                keywords={[
                  item.invoice_id,
                  item.external_order_id,
                  item.currency,
                  item.status,
                  item.network ?? "",
                  item.client_id ?? "",
                ]}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Inspect Invoice"
                      icon={Icon.Eye}
                      target={
                        <InvoiceDetailScreen
                          invoiceId={item.invoice_id}
                          client={client}
                          onMutated={() => void revalidate()}
                        />
                      }
                    />
                    <Action
                      title="Copy Payment URL"
                      icon={Icon.Link}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      onAction={() => void handleCopyPaymentUrl(item)}
                    />
                    <Action
                      title="Open Checkout Page"
                      icon={Icon.Globe}
                      shortcut={Keyboard.Shortcut.Common.Open}
                      onAction={() => void handleOpenCheckout(item)}
                    />
                    {isCancellableInvoiceStatus(item.status) && (
                      <Action
                        title="Cancel Pending Invoice"
                        icon={Icon.XMarkCircle}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => void handleCancelInvoice(item)}
                      />
                    )}
                    <ActionPanel.Section>
                      <Action.CopyToClipboard title="Copy Invoice ID" content={item.invoice_id} />
                      <Action.CopyToClipboard title="Copy External Order ID" content={item.external_order_id} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Refresh"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={() => void revalidate()}
                      />
                      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}
    </List>
  );
}
