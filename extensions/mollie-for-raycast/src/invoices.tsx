import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { formatAmount, formatDate, parseAmount } from "./format";
import { LoadError } from "./load-error";
import { Amount, mollie, useList, useProfiles, withFound, withMollie } from "./mollie";

export interface Invoice {
  id: string;
  invoiceNumber: string | null;
  status:
    | "draft"
    | "issuing"
    | "issued"
    | "pending-payment"
    | "paid"
    | "overdue"
    | "payment-reversed"
    | "cancelled"
    | "expired"
    | "failed";
  memo?: string | null;
  recipient: {
    type: "consumer" | "business";
    givenName?: string | null;
    familyName?: string | null;
    organizationName?: string | null;
    email: string;
    city?: string;
  } | null;
  lines: { description: string; quantity: number; vatRate: string; unitPrice: Amount }[];
  totalAmount: Amount;
  totalVatAmount: Amount;
  amountDue: Amount;
  createdAt: string;
  issuedAt?: string | null;
  paidAt?: string | null;
  dueAt?: string | null;
  _links: { invoicePayment?: { href: string } | null; pdfLink?: { href: string } | null };
}

const STATUS: Record<Invoice["status"], { value: string; color: Color }> = {
  draft: { value: "Draft", color: Color.SecondaryText },
  issuing: { value: "Sending", color: Color.Blue },
  issued: { value: "Open", color: Color.Blue },
  "pending-payment": { value: "Processing", color: Color.Orange },
  paid: { value: "Paid", color: Color.Green },
  overdue: { value: "Overdue", color: Color.Red },
  "payment-reversed": { value: "Reversed", color: Color.Red },
  cancelled: { value: "Canceled", color: Color.SecondaryText },
  expired: { value: "Expired", color: Color.SecondaryText },
  failed: { value: "Failed", color: Color.Red },
};

const status = (invoice: Invoice) => STATUS[invoice.status] ?? { value: invoice.status, color: Color.SecondaryText };

function recipientName(invoice: Invoice) {
  const r = invoice.recipient;
  return r?.organizationName || [r?.givenName, r?.familyName].filter(Boolean).join(" ") || r?.email || "No recipient";
}

function emailDetails(invoice: { recipientName: string }) {
  return {
    subject: "Your invoice",
    body: `Hi ${invoice.recipientName},\n\nHere's your invoice. You can pay it online with the link in this email.\n\nThank you!`,
  };
}

function InvoiceDetail({ invoice }: { invoice: Invoice }) {
  const { Label, TagList, Separator } = List.Item.Detail.Metadata;
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Total" text={formatAmount(invoice.totalAmount)} />
          <Label title="VAT" text={formatAmount(invoice.totalVatAmount)} />
          {invoice.status !== "paid" && Number(invoice.amountDue.value) > 0 && (
            <Label title="Due" text={formatAmount(invoice.amountDue)} />
          )}
          <TagList title="Status">
            <TagList.Item text={status(invoice).value} color={status(invoice).color} />
          </TagList>
          <Separator />
          <Label title="To" text={recipientName(invoice)} />
          {invoice.recipient?.email && <Label title="Email" text={invoice.recipient.email} />}
          {invoice.invoiceNumber && <Label title="Number" text={invoice.invoiceNumber} />}
          <Separator />
          {invoice.lines.map((line, i) => (
            <Label
              key={i}
              title={line.quantity > 1 ? `${line.quantity} × ${line.description}` : line.description}
              text={formatAmount(line.quantity * Number(line.unitPrice.value), line.unitPrice.currency)}
            />
          ))}
          <Separator />
          {invoice.issuedAt && <Label title="Sent" text={formatDate(invoice.issuedAt, true)} />}
          {invoice.dueAt && invoice.status !== "paid" && (
            <Label title="Due date" text={formatDate(invoice.dueAt, true)} />
          )}
          {invoice.paidAt && <Label title="Paid" text={formatDate(invoice.paidAt, true)} />}
          {invoice.memo && <Label title="Memo" text={invoice.memo} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

/** `found`: an invoice to select, shown even when it is older than the loaded pages. */
export function InvoicesList({ found }: { found?: Invoice }) {
  const fetched = useList<Invoice>("/sales-invoices");
  const { isLoading, pagination, error } = fetched;
  // A found invoice may be older than the loaded pages: refetch it too, and drop it once deleted.
  const [current, setCurrent] = useState(found);
  const data = withFound(fetched.data ?? [], current);
  function revalidate(deleted?: Invoice) {
    fetched.revalidate();
    if (!current) return;
    if (deleted?.id === current.id) return setCurrent(undefined);
    mollie<Invoice>(`/sales-invoices/${current.id}`).then(setCurrent, () => setCurrent(undefined));
  }

  async function update(invoice: Invoice, body: object, title: string, done: string) {
    const toast = await showToast(Toast.Style.Animated, title);
    try {
      await mollie(`/sales-invoices/${invoice.id}`, { method: "PATCH", body });
      Object.assign(toast, { style: Toast.Style.Success, title: done });
      revalidate();
    } catch (error) {
      showFailureToast(error, { title: "Couldn't update invoice" });
    }
  }

  async function send(invoice: Invoice) {
    const confirmed = await confirmAlert({
      title: "Send this invoice?",
      message: `${formatAmount(invoice.totalAmount)} to ${invoice.recipient?.email}. It can't be edited after sending.`,
      primaryAction: { title: "Send Invoice" },
    });
    if (!confirmed) return;
    const body = { status: "issued", emailDetails: emailDetails({ recipientName: recipientName(invoice) }) };
    await update(invoice, body, "Sending invoice…", "Invoice sent");
  }

  async function markPaid(invoice: Invoice) {
    const confirmed = await confirmAlert({
      title: "Mark as paid?",
      message: `For when ${recipientName(invoice)} paid ${formatAmount(invoice.amountDue)} another way, eg. by bank transfer.`,
      primaryAction: { title: "Mark as Paid" },
    });
    if (!confirmed) return;
    await update(invoice, { status: "paid", paymentDetails: { source: "manual" } }, "Updating…", "Marked as paid");
  }

  async function remove(invoice: Invoice) {
    const confirmed = await confirmAlert({
      title: "Delete this draft?",
      message: "It can't be restored.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await mollie(`/sales-invoices/${invoice.id}`, { method: "DELETE" });
      await showToast(Toast.Style.Success, "Draft deleted");
      revalidate(invoice);
    } catch (error) {
      showFailureToast(error, { title: "Couldn't delete draft" });
    }
  }

  const create = (
    <Action.Push
      title="Create Invoice"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<InvoiceForm onCreated={() => revalidate()} />}
    />
  );

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      isShowingDetail={data.length > 0}
      selectedItemId={found?.id}
      searchBarPlaceholder="Search invoices"
      actions={<ActionPanel>{create}</ActionPanel>}
    >
      {error && !data.length ? (
        <LoadError error={error} onRetry={() => revalidate()} />
      ) : (
        <List.EmptyView icon={Icon.Receipt} title="No invoices yet" actions={<ActionPanel>{create}</ActionPanel>} />
      )}
      {data.map((invoice) => {
        const pdf = invoice._links.pdfLink?.href;
        const payLink = invoice._links.invoicePayment?.href;
        return (
          <List.Item
            key={invoice.id}
            id={invoice.id}
            title={recipientName(invoice)}
            keywords={[invoice.invoiceNumber ?? "", invoice.recipient?.email ?? "", invoice.id]}
            accessories={[
              invoice.status === "paid" ? {} : { tag: status(invoice) },
              { text: formatAmount(invoice.totalAmount) },
            ]}
            detail={<InvoiceDetail invoice={invoice} />}
            actions={
              <ActionPanel>
                {invoice.status === "draft" && (
                  <Action title="Send Invoice" icon={Icon.Envelope} onAction={() => send(invoice)} />
                )}
                {pdf && <Action.OpenInBrowser title="Open Pdf" icon={Icon.Document} url={pdf} />}
                {payLink && invoice.status !== "paid" && (
                  <Action.CopyToClipboard
                    title="Copy Payment Link"
                    content={payLink}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                  />
                )}
                {create}
                <ActionPanel.Section>
                  {["issued", "overdue"].includes(invoice.status) && (
                    <Action title="Mark as Paid" icon={Icon.CheckCircle} onAction={() => markPaid(invoice)} />
                  )}
                  {invoice.status === "draft" && (
                    <Action
                      title="Delete Draft"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => remove(invoice)}
                    />
                  )}
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => revalidate()}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

const COUNTRIES: [string, string, string][] = [
  ["NL", "Netherlands", "nl_NL"],
  ["BE", "Belgium", "nl_BE"],
  ["DE", "Germany", "de_DE"],
  ["FR", "France", "fr_FR"],
  ["AT", "Austria", "de_AT"],
  ["CH", "Switzerland", "de_CH"],
  ["GB", "United Kingdom", "en_GB"],
  ["US", "United States", "en_US"],
];

const PAYMENT_TERMS = ["7 days", "14 days", "30 days", "45 days", "60 days", "90 days", "120 days"];

type Values = Record<string, string | boolean>;

/** A new invoice, as a draft or sent right away. `name` and `email` prefill it, eg. from a customer. */
export function InvoiceForm({ name, email, onCreated }: { name?: string; email?: string; onCreated?: () => void }) {
  const { pop } = useNavigation();
  const { data: profiles = [], isLoading } = useProfiles();
  const [isBusiness, setIsBusiness] = useState(false);
  const [lines, setLines] = useState(1);
  const submitting = useRef(false);
  const sending = useRef(false);
  const required = (value?: string) => (value?.trim() ? undefined : "Required");
  const { handleSubmit, itemProps, setValidationError } = useForm<Record<string, string>>({
    initialValues: { name: name ?? "", email: email ?? "" },
    validation: {
      name: required,
      email: (value) =>
        required(value) ?? (/^\S+@\S+\.\S+$/.test(value!.trim()) ? undefined : "Enter an email address"),
      street: required,
      postalCode: required,
      city: required,
    },
    onSubmit: (values) => submit(values, sending.current),
  });

  async function submit(values: Values, send: boolean) {
    if (submitting.current) return;
    const text = (id: string) => String(values[id] ?? "").trim();
    const next: Record<string, string> = {};
    const items = Array.from({ length: lines }, (_, i) => ({
      description: text(`description${i}`),
      quantity: Number(text(`quantity${i}`) || 1),
      price: parseAmount(text(`price${i}`)),
      vatRate: text(`vat${i}`),
    }));
    items.forEach((item, i) => {
      if (!item.description) next[`description${i}`] = "Required";
      if (!(item.price >= 0) || !text(`price${i}`)) next[`price${i}`] = "Enter a price, eg. 100,00";
      if (!(item.quantity > 0) || !Number.isInteger(item.quantity)) next[`quantity${i}`] = "Enter a whole number";
    });
    for (const [id, error] of Object.entries(next)) setValidationError(id, error);
    if (Object.keys(next).length) return;

    const [given, ...family] = text("name").split(" ");
    const country = text("country");
    if (send) {
      const confirmed = await confirmAlert({
        title: "Send this invoice?",
        message: `It's emailed to ${text("email")} right away and can't be edited after.`,
        primaryAction: { title: "Send Invoice" },
      });
      if (!confirmed) return;
    }

    const profileId = text("profileId") || profiles[0]?.id;
    if (!profileId) {
      showFailureToast(new Error("Your Mollie profiles are still loading, try again in a moment"), {
        title: "Couldn't create invoice",
      });
      return;
    }
    submitting.current = true;
    const toast = await showToast(Toast.Style.Animated, send ? "Sending invoice…" : "Saving draft…");
    try {
      const invoice = await mollie<Invoice>("/sales-invoices", {
        method: "POST",
        body: {
          profileId,
          status: send ? "issued" : "draft",
          vatMode: values.inclusive ? "inclusive" : "exclusive",
          paymentTerm: text("paymentTerm"),
          memo: text("memo") || undefined,
          recipientIdentifier: text("email").toLowerCase(),
          recipient: {
            type: isBusiness ? "business" : "consumer",
            ...(isBusiness
              ? { organizationName: text("name"), vatNumber: text("vatNumber") || undefined }
              : { givenName: given, familyName: family.join(" ") || given }),
            email: text("email"),
            streetAndNumber: text("street"),
            postalCode: text("postalCode"),
            city: text("city"),
            country,
            locale: COUNTRIES.find(([code]) => code === country)?.[2] ?? "en_US",
          },
          lines: items.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            vatRate: item.vatRate,
            unitPrice: { currency: "EUR", value: item.price.toFixed(2) },
          })),
          emailDetails: send ? emailDetails({ recipientName: text("name") }) : undefined,
        },
      });
      const link = invoice._links.invoicePayment?.href;
      if (send && link) await Clipboard.copy(link);
      Object.assign(toast, {
        style: Toast.Style.Success,
        title: send ? "Invoice sent" : "Draft saved",
        message: send && link ? "Payment link copied" : undefined,
      });
      onCreated?.();
      pop();
    } catch (error) {
      showFailureToast(error, { title: "Couldn't create invoice" });
    } finally {
      submitting.current = false;
    }
  }

  return (
    <Form
      navigationTitle="Create Invoice"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save as Draft"
            icon={Icon.Document}
            onSubmit={(values: Record<string, string>) => {
              sending.current = false;
              return handleSubmit(values);
            }}
          />
          <Action
            title="Add Line"
            icon={Icon.Plus}
            shortcut={{ modifiers: ["cmd"], key: "l" }}
            onAction={() => setLines(lines + 1)}
          />
          {lines > 1 && (
            <Action
              title="Remove Last Line"
              icon={Icon.Minus}
              shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
              onAction={() => setLines(lines - 1)}
            />
          )}
          <Action.SubmitForm
            title="Send Invoice"
            icon={Icon.Envelope}
            shortcut={Keyboard.Shortcut.Common.Duplicate}
            onSubmit={(values: Record<string, string>) => {
              sending.current = true;
              return handleSubmit(values);
            }}
          />
        </ActionPanel>
      }
    >
      {profiles.length > 1 && (
        <Form.Dropdown id="profileId" title="Profile" storeValue>
          {profiles.map((profile) => (
            <Form.Dropdown.Item key={profile.id} value={profile.id} title={profile.name} />
          ))}
        </Form.Dropdown>
      )}
      <Form.Checkbox id="business" label="Send to a business" value={isBusiness} onChange={setIsBusiness} />
      <Form.TextField
        {...itemProps.name}
        title={isBusiness ? "Company" : "Name"}
        placeholder={isBusiness ? "Studio Jansen B.V." : "Anna Jansen"}
      />
      {isBusiness && <Form.TextField id="vatNumber" title="VAT Number" placeholder="Optional, eg. NL123456789B01" />}
      <Form.TextField {...itemProps.email} title="Email" placeholder="anna@example.com" />
      <Form.TextField {...itemProps.street} title="Address" placeholder="Keizersgracht 1" />
      <Form.TextField {...itemProps.postalCode} title="Postal Code" placeholder="1015 CJ" />
      <Form.TextField {...itemProps.city} title="City" placeholder="Amsterdam" />
      <Form.Dropdown id="country" title="Country" storeValue>
        {COUNTRIES.map(([code, title]) => (
          <Form.Dropdown.Item key={code} value={code} title={title} />
        ))}
      </Form.Dropdown>
      {Array.from({ length: lines }, (_, i) => [
        <Form.Separator key={`sep${i}`} />,
        <Form.TextField
          key={`description${i}`}
          {...itemProps[`description${i}`]}
          title={lines > 1 ? `Line ${i + 1}` : "Description"}
          placeholder="Website design"
        />,
        <Form.TextField key={`quantity${i}`} {...itemProps[`quantity${i}`]} title="Quantity" placeholder="1" />,
        <Form.TextField key={`price${i}`} {...itemProps[`price${i}`]} title="Price (EUR)" placeholder="100,00" />,
        <Form.Dropdown key={`vat${i}`} id={`vat${i}`} title="VAT" defaultValue="21.00">
          <Form.Dropdown.Item value="21.00" title="21%" />
          <Form.Dropdown.Item value="9.00" title="9%" />
          <Form.Dropdown.Item value="0.00" title="0%" />
        </Form.Dropdown>,
      ])}
      <Form.Description text="⌘L adds a line" />
      <Form.Separator />
      <Form.Checkbox id="inclusive" label="Prices include VAT" storeValue />
      <Form.Dropdown id="paymentTerm" title="Pay Within" defaultValue="14 days" storeValue>
        {PAYMENT_TERMS.map((term) => (
          <Form.Dropdown.Item key={term} value={term} title={term} />
        ))}
      </Form.Dropdown>
      <Form.TextField id="memo" title="Memo" placeholder="Optional, shown on the invoice" />
    </Form>
  );
}

export default withMollie(() => <InvoicesList />);
