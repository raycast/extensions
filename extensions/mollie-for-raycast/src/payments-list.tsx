import {
  Action,
  ActionPanel,
  Alert,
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
import { showFailureToast, useCachedState, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  formatAmount,
  formatDateTime,
  formatWhen,
  listTag,
  methodIcon,
  methodName,
  parseAmount,
  PAYMENT_STATUSES,
  payer,
  paymentTag,
} from "./format";
import { mollie, Payment, toAmount, useList, withMollie } from "./mollie";

export function PaymentsList({
  path = "/payments",
  title,
  items,
}: {
  path?: string;
  title?: string;
  /** Show these instead of fetching `path`. */
  items?: Payment[];
}) {
  const [status, setStatus] = useState("all");
  const [showingDetail, setShowingDetail] = useCachedState("payments-split-view", true);
  const fetched = useList<Payment>(path, undefined, !items);
  // A fixed set of payments is kept here, so a refund or cancel shows right away.
  const [fixed, setFixed] = useState(items);
  const data = fixed ?? fetched.data ?? [];
  const { isLoading, pagination } = fixed ? { isLoading: false, pagination: undefined } : fetched;
  async function revalidate(changed?: Payment) {
    if (!fixed) return fetched.revalidate();
    if (!changed) return;
    const fresh = await mollie<Payment>(`/payments/${changed.id}`);
    setFixed(fixed.map((p) => (p.id === fresh.id ? fresh : p)));
  }
  const payments = status === "all" ? data : data.filter((p) => p.status === status);

  return (
    <List
      navigationTitle={title}
      isLoading={isLoading}
      pagination={pagination}
      isShowingDetail={showingDetail && payments.length > 0}
      searchBarPlaceholder="Search payments"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by status" value={status} onChange={setStatus}>
          <List.Dropdown.Item title="All Payments" value="all" />
          <List.Dropdown.Section title="Status">
            {PAYMENT_STATUSES.map((s) => (
              <List.Dropdown.Item
                key={s.value}
                title={s.title}
                value={s.value}
                icon={{ source: Icon.Dot, tintColor: s.color }}
              />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      <List.EmptyView icon={Icon.BankNote} title={data.length ? "No matching payments" : "No payments yet"} />
      {payments.map((payment) => (
        <List.Item
          key={payment.id}
          icon={{ value: methodIcon(payment.method), tooltip: methodName(payment.method) }}
          title={payment.description || "No description"}
          subtitle={showingDetail ? undefined : payer(payment)}
          keywords={[payment.id, payment.amount.value, payment.method ?? "", payer(payment) ?? ""]}
          accessories={
            showingDetail
              ? [{ text: formatAmount(payment.amount) }]
              : [
                  listTag(payment),
                  { text: formatWhen(payment.createdAt), tooltip: formatDateTime(payment.createdAt) },
                  { text: formatAmount(payment.amount) },
                ]
          }
          detail={<PaymentDetail payment={payment} />}
          actions={
            <PaymentActions
              payment={payment}
              onChange={() => revalidate(payment)}
              onToggleDetail={() => setShowingDetail(!showingDetail)}
            />
          }
        />
      ))}
    </List>
  );
}

function PaymentDetail({ payment }: { payment: Payment }) {
  const refunded = Number(payment.amountRefunded?.value ?? 0) > 0;
  const card = payment.details?.cardNumber
    ? `${payment.details.cardLabel ?? "Card"} •••• ${payment.details.cardNumber}`
    : undefined;
  const { Label, TagList, Separator } = List.Item.Detail.Metadata;
  const tag = paymentTag(payment) as { tag: { value: string; color: Color } };

  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Amount" text={formatAmount(payment.amount)} />
          {refunded && <Label title="Refunded" text={formatAmount(payment.amountRefunded!)} />}
          {payment.settlementAmount && <Label title="Settlement" text={formatAmount(payment.settlementAmount)} />}
          <TagList title="Status">
            <TagList.Item text={tag.tag.value} color={tag.tag.color} />
            {payment.mode === "test" && <TagList.Item text="Test" color={Color.Orange} />}
          </TagList>
          <Separator />
          <Label title="Method" text={methodName(payment.method)} icon={methodIcon(payment.method)} />
          {payer(payment) && <Label title="Paid by" text={payer(payment)} />}
          {card && <Label title="Card" text={card} />}
          {payment.details?.consumerAccount && <Label title="Account" text={payment.details.consumerAccount} />}
          {payment.countryCode && <Label title="Country" text={payment.countryCode} />}
          <Separator />
          <Label title="Created" text={formatDateTime(payment.createdAt)} />
          {payment.paidAt && <Label title="Paid" text={formatDateTime(payment.paidAt)} />}
          <Label title="Payment ID" text={payment.id} />
          {payment.customerId && <Label title="Customer ID" text={payment.customerId} />}
          {payment.subscriptionId && <Label title="Subscription ID" text={payment.subscriptionId} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function PaymentActions({
  payment,
  onChange,
  onToggleDetail,
}: {
  payment: Payment;
  onChange: () => void;
  onToggleDetail: () => void;
}) {
  const refundable = Number(payment.amountRemaining?.value ?? 0) > 0 && payment.status === "paid";

  async function cancel() {
    const confirmed = await confirmAlert({
      title: "Cancel this payment?",
      message: `${payment.description} · ${formatAmount(payment.amount)}. The customer can no longer pay it.`,
      primaryAction: { title: "Cancel Payment", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Keep Payment" },
    });
    if (!confirmed) return;
    const toast = await showToast(Toast.Style.Animated, "Canceling payment…");
    try {
      await mollie(`/payments/${payment.id}`, { method: "DELETE" });
      Object.assign(toast, { style: Toast.Style.Success, title: "Payment canceled" });
      onChange();
    } catch (error) {
      showFailureToast(error, { title: "Couldn't cancel payment" });
    }
  }

  return (
    <ActionPanel>
      <Action.OpenInBrowser title="Open in Mollie Dashboard" url={payment._links.dashboard.href} />
      <Action
        title="Toggle Details"
        icon={Icon.Sidebar}
        shortcut={{ modifiers: ["cmd"], key: "d" }}
        onAction={onToggleDetail}
      />
      <ActionPanel.Section>
        {refundable && (
          <Action.Push
            title="Refund…"
            icon={Icon.ArrowCounterClockwise}
            shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            target={<RefundForm payment={payment} onRefunded={onChange} />}
          />
        )}
        {payment.isCancelable && (
          <Action
            title="Cancel Payment"
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["ctrl"], key: "x" }}
            onAction={cancel}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {payment._links.checkout && payment.status === "open" && (
          <Action.CopyToClipboard
            title="Copy Checkout Link"
            content={payment._links.checkout.href}
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
          />
        )}
        <Action.CopyToClipboard title="Copy Payment ID" content={payment.id} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard
          title="Copy Amount"
          content={formatAmount(payment.amount)}
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onChange}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function RefundForm({ payment, onRefunded }: { payment: Payment; onRefunded: () => void }) {
  const { pop } = useNavigation();
  const remaining = payment.amountRemaining ?? payment.amount;
  const submitting = useRef(false);
  const full = Number(remaining.value).toFixed(2).replace(".", ",");
  const { handleSubmit, itemProps } = useForm<{ amount: string; description: string }>({
    initialValues: { amount: full, description: "" },
    validation: {
      amount: (value) => {
        const amount = parseAmount(value ?? "");
        return amount > 0 && amount <= Number(remaining.value)
          ? undefined
          : `Enter an amount up to ${formatAmount(remaining)}`;
      },
    },
    onSubmit: submit,
  });

  async function submit(values: { amount: string; description: string }) {
    const value = parseAmount(values.amount);
    const amount = toAmount(value, remaining.currency);
    const confirmed = await confirmAlert({
      title: `Refund ${formatAmount(amount)}?`,
      message: `To the customer for “${payment.description}”. You can cancel it in the dashboard within 2 hours.`,
      primaryAction: { title: "Refund", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed || submitting.current) return;
    submitting.current = true;

    const toast = await showToast(Toast.Style.Animated, "Refunding…");
    try {
      await mollie(`/payments/${payment.id}/refunds`, {
        method: "POST",
        body: { amount, description: values.description || undefined },
      });
      Object.assign(toast, { style: Toast.Style.Success, title: `Refunded ${formatAmount(amount)}` });
      onRefunded();
      pop();
    } catch (error) {
      submitting.current = false;
      showFailureToast(error, { title: "Refund failed" });
    }
  }

  return (
    <Form
      navigationTitle="Refund Payment"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Refund" icon={Icon.ArrowCounterClockwise} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Payment" text={`${payment.description} · ${formatAmount(payment.amount)}`} />
      <Form.TextField
        {...itemProps.amount}
        title={`Amount (${remaining.currency})`}
        placeholder={full}
        info={`Up to ${formatAmount(remaining)} can still be refunded.`}
      />
      <Form.TextField {...itemProps.description} title="Note" placeholder="Optional, may be shown to the customer" />
    </Form>
  );
}

export default withMollie(() => <PaymentsList />);
