import { Color, getPreferenceValues, Icon, Keyboard, MenuBarExtra } from "@raycast/api";
import { openDashboard, openPreferences, openUsageCommand } from "./lib/actions";
import { budgetPercentage, describeBudget, monthlyLimit, MONTHLY_PROGRESS_TOOLTIP } from "./lib/budget";
import { usageRefreshInterval } from "./lib/cache";
import { DASHBOARD_SHORTCUT, OPEN_USAGE_SHORTCUT } from "./lib/shortcuts";
import { useUsage } from "./lib/use-usage";
import {
  formatTokens,
  formatUSD,
  mergeModelBreakdown,
  startOfMonth,
  summarizeMonth,
  toDateString,
} from "./lib/litellm";

export default function Command() {
  const { spendPeriod, showBudgetPercentage, refreshInterval } = getPreferenceValues<Preferences>();
  const todayStr = toDateString(new Date());
  const { activity, budget, isLoading, refresh } = useUsage(
    toDateString(startOfMonth()),
    todayStr,
    usageRefreshInterval(refreshInterval),
  );
  const { data, error } = activity;

  if (error && !data) {
    return (
      <MenuBarExtra
        icon={{ source: Icon.Warning, tintColor: Color.Red }}
        title="🚅"
        tooltip={error.message}
        isLoading={isLoading}
      >
        <MenuBarExtra.Item title={error.message} />
        <MenuBarExtra.Item title="Open Preferences…" icon={Icon.Gear} onAction={openPreferences} />
        <MenuBarExtra.Item title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
      </MenuBarExtra>
    );
  }

  const results = data?.results ?? [];
  const { today: todayTotals, month: monthTotals } = summarizeMonth(results, todayStr);
  const models = mergeModelBreakdown(results).filter((m) => m.spend > 0 || m.apiRequests > 0);

  const monthPct = budgetPercentage(data ? monthTotals.spend : undefined, monthlyLimit(budget.data));
  const budgetDisplay = describeBudget(
    budget.data,
    data ? monthTotals.spend : undefined,
    budget.fetchedAt,
    budget.isStale,
    budget.error,
  );

  const todayLabel = formatUSD(todayTotals.spend);
  const spendLabel = spendPeriod === "monthly" ? formatUSD(monthTotals.spend) : todayLabel;
  const periodLabel = spendPeriod === "monthly" ? "This month's spend" : "Today's spend";
  const title = !data ? "🚅" : `🚅 ${spendLabel}${showBudgetPercentage && monthPct != null ? ` · ${monthPct}%` : ""}`;
  const tooltip = [
    `LiteLLM — ${periodLabel}`,
    showBudgetPercentage && monthPct != null ? MONTHLY_PROGRESS_TOOLTIP : undefined,
    error ? `Usage is cached: ${error.message}` : undefined,
    budget.error
      ? budget.data
        ? "Budget is cached; refresh failed."
        : `Budget unavailable: ${budget.error.message}`
      : budget.isStale
        ? "Budget is cached; refreshing…"
        : undefined,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <MenuBarExtra title={title} tooltip={tooltip} isLoading={isLoading}>
      {error && <MenuBarExtra.Item title="Showing Cached Usage" subtitle={error.message} icon={Icon.Warning} />}
      <MenuBarExtra.Section title="Today">
        <MenuBarExtra.Item
          title="Spend"
          icon={{ source: Icon.BankNote, tintColor: Color.Green }}
          subtitle={todayLabel}
        />
        <MenuBarExtra.Item
          title="Tokens"
          icon={{ source: Icon.Coins, tintColor: Color.Yellow }}
          subtitle={formatTokens(todayTotals.totalTokens)}
        />
        <MenuBarExtra.Item
          title="Requests"
          icon={{ source: Icon.ArrowNe, tintColor: Color.Blue }}
          subtitle={String(todayTotals.apiRequests)}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="This Month">
        <MenuBarExtra.Item
          title="Spend"
          icon={{ source: Icon.BankNote, tintColor: Color.Green }}
          subtitle={formatUSD(monthTotals.spend)}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title={budgetDisplay.title}>
        <MenuBarExtra.Item title="Budget" subtitle={budgetDisplay.amount} tooltip={budgetDisplay.tooltip} />
        {budgetDisplay.detail && <MenuBarExtra.Item title={budgetDisplay.detail} tooltip={budgetDisplay.tooltip} />}
      </MenuBarExtra.Section>

      {models.length > 0 && (
        <MenuBarExtra.Section title="By Model (This Month)">
          {models.map((m) => (
            <MenuBarExtra.Item
              key={m.model}
              title={m.model}
              icon={{ source: Icon.Dot, tintColor: Color.Purple }}
              subtitle={`${formatTokens(m.totalTokens)} · ${m.apiRequests} reqs · ${formatUSD(m.spend)}`}
            />
          ))}
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open Usage"
          icon={Icon.BarChart}
          shortcut={OPEN_USAGE_SHORTCUT}
          onAction={openUsageCommand}
        />
        <MenuBarExtra.Item
          title="Open Dashboard"
          icon={Icon.Globe}
          shortcut={DASHBOARD_SHORTCUT}
          onAction={openDashboard}
        />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={refresh}
        />
        <MenuBarExtra.Item title="Open Preferences…" icon={Icon.Gear} onAction={openPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
