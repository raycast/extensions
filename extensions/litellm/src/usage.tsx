import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List } from "@raycast/api";
import { openPreferences } from "./lib/actions";
import { budgetPercentage, describeBudget, monthlyLimit, MONTHLY_PROGRESS_TOOLTIP } from "./lib/budget";
import { DASHBOARD_SHORTCUT, SHARE_SHORTCUT } from "./lib/shortcuts";
import { useUsage } from "./lib/use-usage";
import {
  daysAgo,
  formatTokens,
  formatUSD,
  getBaseUrl,
  mergeModelBreakdown,
  startOfMonth,
  startOfWeek,
  sumResults,
  toDateString,
  UsageTotals,
} from "./lib/litellm";

const MODEL_COLORS = [Color.Purple, Color.Blue, Color.Magenta, Color.Orange, Color.Green, Color.Yellow];

/** Grey at $0, green up to $100, orange up to $1000, red beyond. */
function amountColor(amount: number): Color {
  if (amount <= 0) return Color.SecondaryText;
  if (amount <= 100) return Color.Green;
  if (amount < 1000) return Color.Orange;
  return Color.Red;
}

interface UsageData {
  totalsToday: UsageTotals;
  totalsWeek: UsageTotals;
  totals7d: UsageTotals;
  totals30d: UsageTotals;
  totalsMonth: UsageTotals;
  models: Array<{ model: string } & UsageTotals>;
}

function usageLine(label: string, totals: UsageTotals): string {
  return `${label}: ${formatUSD(totals.spend)} · ${formatTokens(totals.totalTokens)} tokens · ${totals.apiRequests} reqs`;
}

/** Plain-text, paste-friendly usage summary for sharing. */
function buildShareText(data: UsageData, budgetDisplay: ReturnType<typeof describeBudget>, monthPct?: number): string {
  const monthSuffix = monthPct != null ? ` (${monthPct}% of monthly budget)` : "";

  const lines = [
    "🚅 LiteLLM Usage",
    "",
    usageLine("Today", data.totalsToday),
    usageLine("Last 7 days", data.totals7d),
    usageLine("This month", data.totalsMonth) + monthSuffix,
    "",
    `${budgetDisplay.title}: ${budgetDisplay.amount}`,
    ...(budgetDisplay.detail ? [budgetDisplay.detail] : []),
  ];

  // Skip models with no spend or no requests — they only add noise to a shared summary.
  const models = data.models.filter((m) => m.spend > 0 && m.apiRequests > 0);
  if (models.length > 0) {
    lines.push("", "By model (30 days):");
    for (const m of models) {
      lines.push(
        `  • ${m.model}: ${formatUSD(m.spend)} · ${formatTokens(m.totalTokens)} tokens · ${m.apiRequests} reqs`,
      );
    }
  }

  return lines.join("\n");
}

function ShareUsageDetail({ text }: { text: string }) {
  return (
    <Detail
      navigationTitle="Share Usage"
      markdown={"```\n" + text + "\n```"}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Usage" content={text} />
          <Action.Paste title="Paste Usage" content={text} />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const todayStr = toDateString(new Date());
  const monthStr = toDateString(startOfMonth());
  const weekStr = toDateString(startOfWeek());
  const sevenDaysAgo = toDateString(daysAgo(6));
  const thirtyDaysAgo = toDateString(daysAgo(29));
  // Fetch far enough back to cover both the 30-day trend and the calendar month.
  const startDate = monthStr < thirtyDaysAgo ? monthStr : thirtyDaysAgo;
  const { activity, budget, isLoading, refresh } = useUsage(startDate, todayStr, 0);
  const { error } = activity;
  const results = activity.data?.results ?? [];
  const data: UsageData | undefined = activity.data
    ? {
        totalsToday: sumResults(results.filter((r) => r.date === todayStr)),
        totalsWeek: sumResults(results.filter((r) => r.date >= weekStr)),
        totals7d: sumResults(results.filter((r) => r.date >= sevenDaysAgo)),
        totals30d: sumResults(results.filter((r) => r.date >= thirtyDaysAgo)),
        totalsMonth: sumResults(results.filter((r) => r.date >= monthStr)),
        models: mergeModelBreakdown(results.filter((r) => r.date >= thirtyDaysAgo)),
      }
    : undefined;
  const monthPct = budgetPercentage(data?.totalsMonth.spend, monthlyLimit(budget.data));
  const budgetDisplay = describeBudget(
    budget.data,
    data?.totalsMonth.spend,
    budget.fetchedAt,
    budget.isStale,
    budget.error,
  );

  // Shared actions; pass a value to add a Copy action for that row.
  const actions = (copyValue?: string) => (
    <ActionPanel>
      {copyValue && (
        <Action.CopyToClipboard title="Copy Value" content={copyValue} shortcut={Keyboard.Shortcut.Common.Copy} />
      )}
      {data && (
        <Action.Push
          title="Share Usage"
          icon={Icon.Upload}
          shortcut={SHARE_SHORTCUT}
          target={<ShareUsageDetail text={buildShareText(data, budgetDisplay, monthPct)} />}
        />
      )}
      <Action.OpenInBrowser title="Open Dashboard" url={`${getBaseUrl()}/ui`} shortcut={DASHBOARD_SHORTCUT} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      <Action title="Open Preferences" icon={Icon.Gear} onAction={openPreferences} />
    </ActionPanel>
  );

  if (error && !data) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load usage"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Open Preferences" icon={Icon.Gear} onAction={openPreferences} />
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const totalRow = (title: string, totals: UsageTotals, pct?: number) => {
    const tagValue = pct != null ? `${formatUSD(totals.spend)} · ${pct}%` : formatUSD(totals.spend);
    return (
      <List.Item
        key={title}
        title={title}
        subtitle={`${formatTokens(totals.totalTokens)} tokens · ${totals.apiRequests} reqs`}
        icon={{ source: Icon.Coins, tintColor: amountColor(totals.spend) }}
        accessories={[
          {
            tag: { value: tagValue, color: amountColor(totals.spend) },
            tooltip: pct != null ? MONTHLY_PROGRESS_TOOLTIP : undefined,
          },
        ]}
        actions={actions(formatUSD(totals.spend))}
      />
    );
  };

  // Models are sorted by spend desc. If more than 10 models have spend, cap the
  // list at those with spend to keep it short; otherwise show all (incl. zero-spend).
  const allModels = data?.models ?? [];
  const spendModels = allModels.filter((m) => m.spend > 0);
  const visibleModels = spendModels.length > 10 ? spendModels : allModels;

  return (
    <List isLoading={isLoading}>
      {error && (
        <List.Item title="Showing Cached Usage" subtitle={error.message} icon={Icon.Warning} actions={actions()} />
      )}
      <List.Section title="Totals">
        {data && totalRow("Today", data.totalsToday)}
        {data && totalRow("Last 7 Days", data.totals7d)}
        {data && totalRow("Last 30 Days", data.totals30d)}
        {data && totalRow("This Week", data.totalsWeek)}
        {data && totalRow("This Month", data.totalsMonth, monthPct)}
      </List.Section>

      <List.Section title="Budget">
        <List.Item
          title={budgetDisplay.title}
          subtitle={budgetDisplay.detail}
          icon={budget.error ? Icon.Warning : Icon.BankNote}
          accessories={[{ text: budgetDisplay.amount, tooltip: budgetDisplay.tooltip }]}
          actions={actions(`${budgetDisplay.title}: ${budgetDisplay.amount}`)}
        />
      </List.Section>

      <List.Section title="By Model (30 days)">
        {visibleModels.map((m, i) => (
          <List.Item
            key={m.model}
            title={m.model}
            subtitle={`${formatTokens(m.totalTokens)} tokens · ${m.apiRequests} reqs`}
            icon={{ source: Icon.Dot, tintColor: MODEL_COLORS[i % MODEL_COLORS.length] }}
            accessories={[{ tag: { value: formatUSD(m.spend), color: amountColor(m.spend) } }]}
            actions={actions(formatUSD(m.spend))}
          />
        ))}
      </List.Section>
    </List>
  );
}
