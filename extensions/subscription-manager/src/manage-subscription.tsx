import { Action, ActionPanel, Detail, Icon, LaunchProps, getPreferenceValues } from "@raycast/api";
import { useState } from "react";
import { AddSubscriptionForm } from "./add-subscription";
import { SubscriptionDetail } from "./subscription-detail";
import { SubscriptionList } from "./subscription-list";
import { useRates } from "./rates";
import { useSubscriptions } from "./storage";
import {
  buildCalendarMarkdown,
  formatCurrency,
  formatCycle,
  getBillingDayForMonth,
  getMissingRateCurrencies,
  getMonthSubscriptions,
  getMonthlyTotal,
  getSubscriptionIcon,
} from "./utils";

// Widgets open a specific subscription by launching this command with its id
export default function ManageSubscription({
  launchContext,
}: LaunchProps<{ launchContext?: { subscriptionId?: string } }>) {
  if (launchContext?.subscriptionId) return <SubscriptionDetail id={launchContext.subscriptionId} isRoot />;
  return <CalendarView />;
}

function CalendarView() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const { subscriptions, isLoading } = useSubscriptions();
  const { primaryCurrency } = getPreferenceValues<Preferences>();

  const { data: ratesData, isLoading: ratesLoading } = useRates(primaryCurrency);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const monthName = currentDate.toLocaleString("default", { month: "long" });

  const monthSubs = getMonthSubscriptions(month, year, subscriptions);
  const monthTotal = getMonthlyTotal(subscriptions, month, year, primaryCurrency, ratesData);
  const missingRateCurrencies = getMissingRateCurrencies(subscriptions, month, year, primaryCurrency, ratesData);

  const markdown = buildCalendarMarkdown(year, month, subscriptions);

  function prevMonth() {
    setCurrentDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  }

  function nextMonth() {
    setCurrentDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  }

  function goToToday() {
    setCurrentDate(new Date());
  }

  return (
    <Detail
      isLoading={isLoading || ratesLoading}
      navigationTitle="Subscription Manager"
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title={
              missingRateCurrencies.length > 0
                ? `Monthly Total (${primaryCurrency}, partial)`
                : `Monthly Total (${primaryCurrency})`
            }
            text={ratesLoading ? "Loading…" : formatCurrency(monthTotal, primaryCurrency)}
            icon={Icon.BankNote}
          />
          {missingRateCurrencies.length > 0 && (
            <Detail.Metadata.Label
              title="Missing Rates"
              text={missingRateCurrencies.join(", ")}
              icon={Icon.ExclamationMark}
            />
          )}
          <Detail.Metadata.Label title="Subscriptions" text={`${monthSubs.length} this month`} icon={Icon.Calendar} />
          <Detail.Metadata.Separator />
          {monthSubs.length > 0 ? (
            monthSubs.map((sub, i) => (
              <Detail.Metadata.Label
                key={sub.id}
                title={
                  i === 0 ||
                  getBillingDayForMonth(monthSubs[i - 1], month, year) !== getBillingDayForMonth(sub, month, year)
                    ? `${getBillingDayForMonth(sub, month, year)} ${monthName}`
                    : ""
                }
                text={`${sub.name} · ${formatCurrency(sub.amount, sub.currency)} ${formatCycle(sub.billingCycle)}`}
                icon={getSubscriptionIcon(sub)}
              />
            ))
          ) : (
            <Detail.Metadata.Label title="No subscriptions" text="Press ⌘N to add" icon={Icon.Plus} />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.Push
            title="All Subscriptions"
            icon={Icon.List}
            shortcut={{ modifiers: ["cmd"], key: "l" }}
            target={<SubscriptionList />}
          />
          <ActionPanel.Section title="Navigation">
            <Action
              title="Previous Month"
              icon={Icon.ChevronLeft}
              shortcut={{ modifiers: [], key: "arrowLeft" }}
              onAction={prevMonth}
            />
            <Action
              title="Next Month"
              icon={Icon.ChevronRight}
              shortcut={{ modifiers: [], key: "arrowRight" }}
              onAction={nextMonth}
            />
            <Action
              title="Go to Today"
              icon={Icon.Calendar}
              shortcut={{ modifiers: [], key: "t" }}
              onAction={goToToday}
            />
          </ActionPanel.Section>

          <ActionPanel.Section title="Manage">
            <Action.Push
              title="Add Subscription"
              icon={Icon.Plus}
              shortcut={{ modifiers: ["cmd"], key: "n" }}
              target={<AddSubscriptionForm />}
            />
          </ActionPanel.Section>

          {monthSubs.length > 0 && (
            <ActionPanel.Section title={`${monthName} ${year}`}>
              {monthSubs.map((sub) => (
                <Action.Push
                  key={sub.id}
                  title={`${getBillingDayForMonth(sub, month, year)} ${monthName} · ${sub.name}`}
                  icon={getSubscriptionIcon(sub)}
                  target={<SubscriptionDetail id={sub.id} />}
                />
              ))}
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}
