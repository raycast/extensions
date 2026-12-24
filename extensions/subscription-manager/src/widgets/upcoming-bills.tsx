import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useSubscriptions } from "../storage";
import { Subscription } from "../types";
import { formatCurrency, getNextBillingDate, getSubscriptionIcon } from "../utils";

const MAX_ITEMS = 12;
const DAY_MS = 24 * 60 * 60 * 1000;

function daysUntil(date: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((date.getTime() - today.getTime()) / DAY_MS);
}

function formatDue(days: number, date: Date): Widget.Text {
  if (days === 0) return { value: "Today", color: Color.Red };
  if (days === 1) return { value: "Tomorrow", color: Color.Orange };
  if (days <= 7) return `in ${days} days`;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function getUpcomingBills(subscriptions: Subscription[]) {
  return subscriptions
    .filter((sub) => sub.status === "active")
    .map((sub) => ({ sub, date: getNextBillingDate(sub) }))
    .filter((bill): bill is { sub: Subscription; date: Date } => bill.date !== null)
    .sort((a, b) => a.date.getTime() - b.date.getTime() || a.sub.name.localeCompare(b.sub.name))
    .slice(0, MAX_ITEMS);
}

function openCommand(name: string, context?: Record<string, string>) {
  return launchCommand({ name, type: LaunchType.UserInitiated, context });
}

export default function UpcomingBills() {
  const { subscriptions, isLoading } = useSubscriptions();
  const bills = getUpcomingBills(subscriptions);
  const hasSubscriptions = subscriptions.some((sub) => sub.status === "active");

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Open Calendar" icon={Icon.Calendar} onAction={() => openCommand("manage-subscription")} />
          <Action title="Add Subscription" icon={Icon.Plus} onAction={() => openCommand("add-subscription")} />
        </ActionPanel>
      }
    >
      {hasSubscriptions ? (
        <Widget.EmptyState title="No upcoming bills" subtitle="Nothing bills in the next year" />
      ) : (
        <Widget.EmptyState title="No subscriptions yet" subtitle="Add one to see what's due next" />
      )}
      {bills.map(({ sub, date }) => {
        const days = daysUntil(date);
        return (
          <Widget.List.Item
            key={sub.id}
            id={sub.id}
            title={sub.name}
            icon={getSubscriptionIcon(sub)}
            accessories={[
              { text: formatCurrency(sub.amount, sub.currency) },
              {
                text: formatDue(days, date),
                tooltip: date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }),
              },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Open Subscription"
                  icon={Icon.Eye}
                  onAction={() => openCommand("manage-subscription", { subscriptionId: sub.id })}
                />
                <Action
                  title="Open Calendar"
                  icon={Icon.Calendar}
                  onAction={() => openCommand("manage-subscription")}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
