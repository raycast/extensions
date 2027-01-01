import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, List, showToast, Toast, Keyboard } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { formatAmount, formatDate, formatTotals, methodIcon } from "./format";
import { Amount, list, mollie, useList, withMollie } from "./mollie";
import { PaymentsList } from "./payments-list";

type Status = "active" | "pending" | "canceled" | "suspended" | "completed";

export interface Subscription {
  id: string;
  customerId: string;
  status: Status;
  amount: Amount;
  times: number | null;
  timesRemaining: number | null;
  interval: string;
  nextPaymentDate: string | null;
  description: string;
  method: string | null;
}

interface Customer {
  id: string;
  name: string | null;
  email: string | null;
}

const STATUSES: { value: Status; title: string; color: Color }[] = [
  { value: "active", title: "Active", color: Color.Green },
  { value: "pending", title: "Pending", color: Color.Orange },
  { value: "suspended", title: "Suspended", color: Color.Red },
  { value: "completed", title: "Completed", color: Color.Blue },
  { value: "canceled", title: "Canceled", color: Color.SecondaryText },
];

/** "1 month" → "Monthly", "2 weeks" → "Every 2 weeks". */
export function interval(value: string) {
  const [count, unit] = value.split(" ");
  if (count === "1")
    return (
      { day: "Daily", days: "Daily", week: "Weekly", weeks: "Weekly", month: "Monthly", months: "Monthly" }[unit] ??
      value
    );
  if (value === "12 months") return "Yearly";
  return `Every ${value}`;
}

/** Normalized to a month, to sum recurring revenue across intervals. */
function monthly(subscription: Subscription) {
  const [count, unit] = subscription.interval.split(" ");
  const perMonth = { day: 30.44, days: 30.44, week: 4.345, weeks: 4.345, month: 1, months: 1 }[unit] ?? 0;
  return (Number(subscription.amount.value) * perMonth) / Number(count);
}

function Command() {
  const [status, setStatus] = useState("all");
  const { data = [], isLoading, pagination, revalidate } = useList<Subscription>("/subscriptions");
  // ponytail: first 250 customers only; look up per customer if names go missing on big accounts.
  const { data: customers } = useCachedPromise(async () => {
    const { items } = await list<Customer>("/customers");
    return Object.fromEntries(items.map((c) => [c.id, c]));
  });
  const subscriptions = status === "all" ? data : data.filter((s) => s.status === status);

  const mrr: Record<string, number> = {};
  for (const s of data.filter((s) => s.status === "active"))
    mrr[s.amount.currency] = (mrr[s.amount.currency] ?? 0) + monthly(s);

  async function cancel(subscription: Subscription) {
    const confirmed = await confirmAlert({
      title: "Cancel this subscription?",
      message: `${subscription.description} · ${formatAmount(subscription.amount)} ${interval(subscription.interval).toLowerCase()}. This can't be undone.`,
      primaryAction: { title: "Cancel Subscription", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Keep Subscription" },
    });
    if (!confirmed) return;
    const toast = await showToast(Toast.Style.Animated, "Canceling subscription…");
    try {
      await mollie(`/customers/${subscription.customerId}/subscriptions/${subscription.id}`, { method: "DELETE" });
      Object.assign(toast, { style: Toast.Style.Success, title: "Subscription canceled" });
      revalidate();
    } catch (error) {
      showFailureToast(error, { title: "Couldn't cancel subscription" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Search subscriptions"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by status" value={status} onChange={setStatus}>
          <List.Dropdown.Item title="All Subscriptions" value="all" />
          <List.Dropdown.Section title="Status">
            {STATUSES.map((s) => (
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
      <List.EmptyView icon={Icon.Calendar} title={data.length ? "No matching subscriptions" : "No subscriptions yet"} />
      <List.Section
        title="Recurring revenue"
        subtitle={
          data.length
            ? `${formatTotals(mrr)} per month${pagination?.hasMore ? `, from the ${data.length} loaded` : ""}`
            : undefined
        }
      >
        {subscriptions.map((subscription) => {
          const customer = customers?.[subscription.customerId];
          const who = customer?.name || customer?.email || subscription.customerId;
          const s = STATUSES.find((s) => s.value === subscription.status);
          const accessories: List.Item.Accessory[] = [
            subscription.status === "active" && subscription.nextPaymentDate
              ? { text: formatDate(subscription.nextPaymentDate), tooltip: "Next payment" }
              : { tag: { value: s?.title ?? subscription.status, color: s?.color ?? Color.SecondaryText } },
            {
              text: `${formatAmount(subscription.amount)} ${interval(subscription.interval).toLowerCase()}`,
              tooltip: subscription.timesRemaining ? `${subscription.timesRemaining} payments left` : undefined,
            },
          ];

          return (
            <List.Item
              key={subscription.id}
              icon={methodIcon(subscription.method)}
              title={subscription.description || "No description"}
              subtitle={who}
              keywords={[subscription.id, subscription.customerId, customer?.email ?? ""]}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser
                    title="Open in Mollie Dashboard"
                    url={`https://my.mollie.com/dashboard/customers/${subscription.customerId}/subscriptions/${subscription.id}`}
                  />
                  <Action.Push
                    title="View Payments"
                    icon={Icon.List}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                    target={
                      <PaymentsList
                        path={`/customers/${subscription.customerId}/subscriptions/${subscription.id}/payments`}
                        title={subscription.description}
                      />
                    }
                  />
                  {(subscription.status === "active" || subscription.status === "pending") && (
                    <Action
                      title="Cancel Subscription"
                      icon={Icon.XMarkCircle}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => cancel(subscription)}
                    />
                  )}
                  <ActionPanel.Section>
                    {customer?.email && (
                      <Action.CopyToClipboard
                        title="Copy Customer Email"
                        content={customer.email}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                      />
                    )}
                    <Action.CopyToClipboard
                      title="Copy Subscription ID"
                      content={subscription.id}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action.CopyToClipboard title="Copy Customer ID" content={subscription.customerId} />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

export default withMollie(Command);
