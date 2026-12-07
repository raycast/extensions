import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  PAYMOS_COMMON_FIAT_CURRENCIES,
  PAYMOS_DEPOSIT_NETWORKS,
  PAYMOS_GOLD_BACKED_ASSETS,
  PAYMOS_STABLECOINS,
  PaymosClient,
  detectKeyInfo,
  formatUnixTimestampIso,
  generateExternalOrderId,
  isAcceptedCryptoAsset,
  isValidDecimalAmount,
  type Invoice,
} from "./api/paymos";
import { formatInvoiceStatusLabel, invoiceStatusColor } from "./utils/invoice-status";

interface CreateInvoiceFormValues {
  amount: string;
  currency: string;
  network: string;
  externalOrderId: string;
  projectId: string;
  clientId: string;
  customerFeePercent: string;
}

function CreatedInvoiceDetail({ invoice }: { invoice: Invoice }) {
  const { pop } = useNavigation();
  const createdDisplay = formatUnixTimestampIso(invoice.created_at) ?? String(invoice.created_at);
  const expiresDisplay =
    invoice.expires_at !== undefined
      ? (formatUnixTimestampIso(invoice.expires_at) ?? String(invoice.expires_at))
      : undefined;

  const lines = [
    `# Invoice \`${invoice.invoice_id}\``,
    "",
    `The hosted checkout URL has been copied to your clipboard:`,
    "",
    `[${invoice.payment_url}](${invoice.payment_url})`,
    "",
    "## Order Summary",
    `- **Amount:** \`${invoice.order.amount} ${invoice.order.currency}\``,
    `- **External Order ID:** \`${invoice.order.external_id}\``,
    `- **Project ID:** \`${invoice.project_id}\``,
    `- **Environment:** ${invoice.is_test ? "Sandbox (`pk_test_*`)" : "Production (`pk_live_*`)"}`,
  ];

  if (invoice.order.network) {
    lines.push(`- **Locked Network:** \`${invoice.order.network}\``);
  }
  if (invoice.order.client_id) {
    lines.push(`- **Client ID:** \`${invoice.order.client_id}\``);
  }
  if (invoice.payment?.address) {
    lines.push("", "## Assigned Deposit Address", `\`${invoice.payment.address}\``);
  }

  return (
    <Detail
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
          <Detail.Metadata.Label title="Network" text={invoice.order.network ?? "Payer selects on checkout"} />
          <Detail.Metadata.Label title="External Order ID" text={invoice.order.external_id} />
          <Detail.Metadata.Label title="Created (UTC)" text={createdDisplay} />
          {expiresDisplay && <Detail.Metadata.Label title="Expires (UTC)" text={expiresDisplay} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="Hosted Checkout" target={invoice.payment_url} text={invoice.payment_url} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Payment URL" content={invoice.payment_url} icon={Icon.Link} />
          <Action.OpenInBrowser title="Open Checkout Page" url={invoice.payment_url} />
          <Action.CopyToClipboard
            title="Copy Invoice ID"
            content={invoice.invoice_id}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard title="Copy External Order ID" content={invoice.order.external_id} />
          <Action
            title="Create Another Invoice"
            icon={Icon.PlusCircle}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={() => pop()}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

export default function CreateInvoiceCommand() {
  const preferences = getPreferenceValues<Preferences>();
  const { push } = useNavigation();

  const [initialOrderId] = useState<string>(() => generateExternalOrderId());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const apiKey = preferences.apiKey?.trim() ?? "";
  const apiSecret = preferences.apiSecret?.trim() ?? "";
  const hasCredentials = apiKey !== "" && apiSecret !== "";
  const keyInfo = detectKeyInfo(apiKey);

  const { handleSubmit, itemProps, values, setValue } = useForm<CreateInvoiceFormValues>({
    initialValues: {
      amount: "",
      currency: "USD",
      network: "",
      externalOrderId: initialOrderId,
      projectId: preferences.projectId ?? "",
      clientId: "",
      customerFeePercent: "",
    },
    validation: {
      amount: (value) => {
        const trimmed = value?.trim() ?? "";
        if (!trimmed) return "Amount is required (e.g. 25.00)";
        if (!isValidDecimalAmount(trimmed)) return "Enter a positive decimal amount, e.g. 25.00";
      },
      currency: FormValidation.Required,
      externalOrderId: (value) => {
        const trimmed = value?.trim() ?? "";
        if (!trimmed || trimmed.length > 128) return "External Order ID must be 1 to 128 characters";
      },
      projectId: (value) => {
        if (!value?.trim()) return "Project ID is required (e.g. prj_...)";
      },
      clientId: (value) => {
        if (value && value.trim().length > 200) return "Client ID must be 200 characters or fewer";
      },
      customerFeePercent: (value) => {
        const trimmed = value?.trim() ?? "";
        if (trimmed !== "" && (!/^\d+$/.test(trimmed) || Number(trimmed) < 0 || Number(trimmed) > 100)) {
          return "Must be a whole number from 0 to 100";
        }
      },
    },
    async onSubmit(formValues) {
      if (submittingRef.current) return;

      if (!hasCredentials) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Paymos API credentials required",
          message: "Configure your Payment API key (pk_test_* / pk_live_*) and secret in Extension Preferences.",
          primaryAction: {
            title: "Open Extension Preferences",
            onAction: () => {
              void openExtensionPreferences();
            },
          },
        });
        return;
      }

      submittingRef.current = true;
      setIsSubmitting(true);

      try {
        const trimmedAmount = (formValues.amount ?? "").trim();
        const trimmedProjectId = (formValues.projectId ?? "").trim();
        const trimmedOrderId = (formValues.externalOrderId ?? "").trim();
        const trimmedFee = (formValues.customerFeePercent ?? "").trim();
        const parsedFee = trimmedFee !== "" ? Number(trimmedFee) : undefined;
        const networkToSend = isAcceptedCryptoAsset(formValues.currency ?? "")
          ? (formValues.network ?? "").trim() || undefined
          : undefined;

        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Creating Paymos invoice...",
        });
        const client = new PaymosClient({ apiKey, apiSecret });

        const invoice = await client.createInvoice({
          project_id: trimmedProjectId,
          amount: trimmedAmount,
          currency: formValues.currency,
          network: networkToSend,
          external_order_id: trimmedOrderId,
          client_id: (formValues.clientId ?? "").trim() || undefined,
          customer_fee_percent: parsedFee,
        });

        await Clipboard.copy(invoice.payment_url);
        toast.style = Toast.Style.Success;
        toast.title = "Invoice created";
        toast.message = `${invoice.invoice_id} — payment_url copied to clipboard`;

        setValue("externalOrderId", generateExternalOrderId());
        push(<CreatedInvoiceDetail invoice={invoice} />);
      } catch (error) {
        await showFailureToast(error, { title: "Failed to create invoice" });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  const cryptoSelected = isAcceptedCryptoAsset(values.currency ?? "USD");

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Invoice" icon={Icon.CheckCircle} onSubmit={handleSubmit} />
          <Action
            title="Regenerate External Order ID"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => setValue("externalOrderId", generateExternalOrderId())}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      {!hasCredentials && (
        <Form.Description
          title="Credentials Required"
          text="Configure your Paymos Payment API key (pk_test_* or pk_live_*) and API secret in Extension Preferences before submitting."
        />
      )}

      {keyInfo.keyType === "payout" && (
        <Form.Description
          title="API Key Scope Warning"
          text="Your configured key starts with rk_ (Payout key). Creating invoices requires a Payment key (pk_test_* or pk_live_*). Update your preferences before submitting."
        />
      )}

      <Form.TextField
        title="Amount"
        placeholder="50.00"
        info="Exact decimal string (e.g. 50.00). Paymos never uses binary floating-point rounding."
        {...itemProps.amount}
      />

      <Form.Dropdown title="Currency" {...itemProps.currency}>
        <Form.Dropdown.Section title="Fiat (Payer Selects Crypto on Checkout)">
          {PAYMOS_COMMON_FIAT_CURRENCIES.map((code) => (
            <Form.Dropdown.Item key={code} value={code} title={code} />
          ))}
        </Form.Dropdown.Section>
        <Form.Dropdown.Section title="Stablecoins">
          {PAYMOS_STABLECOINS.map((symbol) => (
            <Form.Dropdown.Item key={symbol} value={symbol} title={symbol} />
          ))}
        </Form.Dropdown.Section>
        <Form.Dropdown.Section title="Gold-Backed Asset">
          {PAYMOS_GOLD_BACKED_ASSETS.map((symbol) => (
            <Form.Dropdown.Item key={symbol} value={symbol} title={`${symbol} (Tether Gold)`} />
          ))}
        </Form.Dropdown.Section>
      </Form.Dropdown>

      {cryptoSelected ? (
        <Form.Dropdown
          title="Deposit Network"
          info="Select one of the 13 deposit networks to lock this crypto invoice to a specific network, or leave on checkout selection. Fiat invoices always omit network."
          {...itemProps.network}
        >
          <Form.Dropdown.Item value="" title="Let payer choose on checkout" />
          <Form.Dropdown.Section title="Mainnet Deposit Networks (13)">
            {PAYMOS_DEPOSIT_NETWORKS.map((net) => (
              <Form.Dropdown.Item key={net} value={net} title={net} />
            ))}
          </Form.Dropdown.Section>
        </Form.Dropdown>
      ) : (
        <Form.Description
          title="Deposit Network"
          text="Omitted for fiat-priced invoices — the payer selects their preferred crypto asset and deposit network on the hosted checkout page."
        />
      )}

      <Form.Separator />

      <Form.TextField
        title="External Order ID"
        placeholder="raycast-order-123"
        info="Idempotency key unique per project (max 128 chars). Reusing the same ID returns the existing invoice."
        {...itemProps.externalOrderId}
      />

      <Form.TextField title="Project ID" placeholder="prj_..." {...itemProps.projectId} />

      <Form.TextField
        title="Client ID (Optional)"
        placeholder="cust_42"
        info="Optional merchant customer identifier echoed back on invoice reads and list items (max 200 chars)."
        {...itemProps.clientId}
      />

      <Form.TextField
        title="Customer Fee % (Optional)"
        placeholder="0–100"
        info="Optional 0–100 integer overriding the project fee pass-through setting for this invoice."
        {...itemProps.customerFeePercent}
      />

      <Form.Description
        title="Endpoint"
        text={`POST https://api.paymos.io/v1/invoices (${keyInfo.environment === "sandbox" ? "Sandbox" : keyInfo.environment === "production" ? "Production" : "Authenticated with HMAC-SHA256"})`}
      />
    </Form>
  );
}
