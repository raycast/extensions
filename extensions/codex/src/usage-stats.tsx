import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  type CodexRateLimit,
  type CodexRateLimitWindow,
  type CodexUsage,
  readCodexUsage,
} from "./utils/app-server";
import {
  formatCompactTimestampSeconds,
  formatCompactTokens,
} from "./utils/format";
import { openCodexApp } from "./utils/launch";
import { revalidateWithToast } from "./utils/raycast";
import { calculateRecentTokenUsage } from "./utils/token-usage";
import {
  estimateRunway,
  weeklyMinutes,
  quotaWindows,
  creditBalance,
  creditNumber,
  readCredits,
} from "./utils/usage-metrics";

type RateLimitRow = {
  id: string;
  title: string;
  window: CodexRateLimitWindow;
  isSpark: boolean;
};

export default function UsageStatsCommand() {
  const usageState = usePromise(readCodexUsage, [], {
    failureToastOptions: { title: "Couldn't load Codex usage" },
  });
  const data = usageState.data;

  return (
    <List
      isLoading={usageState.isLoading}
      filtering={{ keepSectionOrder: true }}
      searchBarPlaceholder="Search Codex usage"
    >
      {data ? (
        <>
          <RateLimitsSection data={data} onRefresh={usageState.revalidate} />
          <ResetsSection data={data} onRefresh={usageState.revalidate} />
          <CreditsSection data={data} onRefresh={usageState.revalidate} />
          <UsageSection data={data} onRefresh={usageState.revalidate} />
        </>
      ) : null}

      {!usageState.isLoading && usageState.error && !data ? (
        <List.EmptyView
          title="Couldn't Load Usage Stats"
          description={usageState.error.message}
          icon={Icon.Warning}
          actions={<UsageActions onRefresh={usageState.revalidate} />}
        />
      ) : null}
    </List>
  );
}

function RateLimitsSection({
  data,
  onRefresh,
}: {
  data: CodexUsage;
  onRefresh: () => Promise<CodexUsage | undefined>;
}) {
  const rows = buildRateLimitRows(data);
  const weekly = quotaWindows(data.rateLimits).find(
    (window) => window.duration === weeklyMinutes,
  );
  const forecast = weekly && estimateRunway(weekly, Date.now());
  // Codex says this permission overrides the percentages, so a blocked
  // account must not look like it has healthy quota left.
  const isUsageBlocked = data.rateLimits.ordinaryUsageAllowed === false;

  return (
    <List.Section title="Rate Limits" subtitle={getPlanName(data)}>
      {isUsageBlocked ? (
        <List.Item
          id="included-usage-blocked"
          title="Included Usage Blocked"
          subtitle="Codex reports this account cannot use included usage"
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          actions={<UsageActions onRefresh={onRefresh} />}
        />
      ) : null}
      {forecast && !isUsageBlocked && (
        <List.Item
          title="Weekly Forecast"
          subtitle="At current pace"
          icon={{
            source: Icon.LineChart,
            tintColor: forecast.lastsUntilReset ? Color.Green : Color.Orange,
          }}
          accessories={[
            {
              text: forecast.lastsUntilReset
                ? "Lasts until reset"
                : `May run out ${formatResetDate(forecast.exhaustedAt / 1000)}`,
            },
          ]}
          actions={<UsageActions onRefresh={onRefresh} />}
        />
      )}
      {rows.map((row) => {
        const remaining = Math.max(
          0,
          Math.min(100, Math.round(100 - row.window.usedPercent)),
        );
        const color =
          row.isSpark || isUsageBlocked
            ? Color.SecondaryText
            : getRemainingColor(remaining);

        return (
          <List.Item
            key={row.id}
            id={row.id}
            title={row.title}
            subtitle={formatWindowDuration(row.window.windowDurationMins)}
            icon={{ source: getProgressIcon(remaining), tintColor: color }}
            accessories={[
              ...(row.window.resetsAt
                ? [{ text: `Resets ${formatResetDate(row.window.resetsAt)}` }]
                : []),
              { tag: { value: `${remaining}% remaining`, color } },
            ]}
            actions={<UsageActions onRefresh={onRefresh} />}
          />
        );
      })}
    </List.Section>
  );
}

function ResetsSection({
  data,
  onRefresh,
}: {
  data: CodexUsage;
  onRefresh: () => Promise<CodexUsage | undefined>;
}) {
  const resetCredits = data.rateLimits.rateLimitResetCredits;
  if (!resetCredits) return null;

  const count = resetCredits.availableCount;
  const availableCredits = (resetCredits.credits ?? [])
    .filter((credit) => credit.status === "available")
    .sort(
      (a, b) =>
        (a.expiresAt ?? Number.POSITIVE_INFINITY) -
        (b.expiresAt ?? Number.POSITIVE_INFINITY),
    );

  return (
    <List.Section title="Resets" subtitle={`${count} available`}>
      {availableCredits.length > 0 ? (
        availableCredits.map((credit, index) => (
          <List.Item
            key={`reset-credit-${index}`}
            id={`reset-credit-${index}`}
            title={credit.title ?? "Full Reset"}
            subtitle="Rate limit reset credit"
            icon={{
              source: Icon.ArrowCounterClockwise,
              tintColor: Color.Green,
            }}
            accessories={
              credit.expiresAt
                ? [
                    {
                      text: `Expires ${formatExpirationDate(credit.expiresAt)}`,
                    },
                  ]
                : []
            }
            actions={<UsageActions onRefresh={onRefresh} />}
          />
        ))
      ) : (
        <List.Item
          id="reset-credits"
          title="Full Resets"
          subtitle="Rate limit reset credit"
          icon={{
            source: Icon.ArrowCounterClockwise,
            tintColor: count > 0 ? Color.Green : Color.SecondaryText,
          }}
          accessories={[
            {
              tag: {
                value: `${count} available`,
                color: count > 0 ? Color.Green : Color.SecondaryText,
              },
            },
          ]}
          actions={<UsageActions onRefresh={onRefresh} />}
        />
      )}
    </List.Section>
  );
}

function CreditsSection({
  data,
  onRefresh,
}: {
  data: CodexUsage;
  onRefresh: () => Promise<CodexUsage | undefined>;
}) {
  const credits = readCredits(data.rateLimits);
  if (!credits) return null;
  const { balance, monthlySpend } = credits;

  return (
    <List.Section title="Credits">
      {balance !== undefined && (
        <List.Item
          id="credit-balance"
          title="Credits Left"
          subtitle={creditBalance(balance)}
          icon={Icon.Coins}
          actions={<UsageActions onRefresh={onRefresh} />}
        />
      )}
      {monthlySpend && (
        <List.Item
          id="monthly-credit-spend"
          title="Credits Used This Month"
          subtitle={
            monthlySpend.limit === undefined
              ? creditNumber.format(monthlySpend.used)
              : `${creditNumber.format(monthlySpend.used)} / ${creditNumber.format(monthlySpend.limit)}`
          }
          icon={Icon.Coins}
          accessories={
            monthlySpend.resetsAt
              ? [
                  {
                    text: `Resets ${formatCompactTimestampSeconds(monthlySpend.resetsAt)}`,
                  },
                ]
              : []
          }
          actions={<UsageActions onRefresh={onRefresh} />}
        />
      )}
    </List.Section>
  );
}

function UsageSection({
  data,
  onRefresh,
}: {
  data: CodexUsage;
  onRefresh: () => Promise<CodexUsage | undefined>;
}) {
  // Null means Codex returned no daily data, which is not the same as zero.
  const buckets = data.tokenUsage.dailyUsageBuckets;
  const summary = data.tokenUsage.summary;
  const recentUsage = buckets ? calculateRecentTokenUsage(buckets) : null;

  const rows = [
    {
      id: "usage-today",
      title: "Today",
      value: formatTokens(recentUsage?.todayTokens ?? null),
    },
    {
      id: "usage-week",
      title: "Last 7 Days",
      value: formatTokens(recentUsage?.lastSevenDaysTokens ?? null),
    },
    {
      id: "usage-lifetime",
      title: "Lifetime",
      value: formatTokens(summary.lifetimeTokens),
    },
    {
      id: "usage-streak",
      title: "Current Streak",
      value:
        summary.currentStreakDays === null
          ? "Unavailable"
          : `${summary.currentStreakDays} ${summary.currentStreakDays === 1 ? "day" : "days"}`,
    },
  ];

  return (
    <List.Section title="Usage">
      {rows.map((row) => (
        <List.Item
          key={row.id}
          id={row.id}
          title={row.title}
          accessories={[{ text: row.value }]}
          actions={<UsageActions onRefresh={onRefresh} />}
        />
      ))}
    </List.Section>
  );
}

function UsageActions({
  onRefresh,
}: {
  onRefresh: () => Promise<CodexUsage | undefined>;
}) {
  return (
    <ActionPanel>
      <Action
        title="Refresh Usage"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() =>
          revalidateWithToast(onRefresh, {
            successTitle: "Usage Refreshed",
            failureTitle: "Couldn't refresh Codex usage",
          })
        }
      />
      <ActionPanel.Section>
        <Action
          title="Open Codex"
          icon={Icon.AppWindow}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={openCodexApp}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function buildRateLimitRows(data: CodexUsage): RateLimitRow[] {
  const rateLimits = data.rateLimits.rateLimitsByLimitId;
  const entries: Array<[string, CodexRateLimit]> = rateLimits
    ? Object.entries(rateLimits).filter(
        (entry): entry is [string, CodexRateLimit] => Boolean(entry[1]),
      )
    : [
        [
          data.rateLimits.rateLimits.limitId ?? "codex",
          data.rateLimits.rateLimits,
        ],
      ];

  return entries
    .flatMap(([id, limit]) => {
      const title = limit.limitName ?? (id === "codex" ? "Codex" : id);
      const isSpark = /spark/i.test(id) || /spark/i.test(title);
      return [limit.primary, limit.secondary].flatMap((window, index) =>
        window ? [{ id: `${id}-${index}`, title, window, isSpark }] : [],
      );
    })
    .sort((left, right) => Number(left.isSpark) - Number(right.isSpark));
}

function getPlanName(data: CodexUsage): string | undefined {
  const planType = data.rateLimits.rateLimits.planType;

  if (!planType || planType === "unknown") {
    return undefined;
  }

  if (planType === "prolite") {
    return "Pro 5x";
  }

  if (planType === "pro") {
    return "Pro 20x";
  }

  return planType
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function getProgressIcon(remaining: number): Icon {
  if (remaining <= 25) return Icon.CircleProgress25;
  if (remaining <= 50) return Icon.CircleProgress50;
  if (remaining <= 75) return Icon.CircleProgress75;
  return Icon.CircleProgress100;
}

function getRemainingColor(remaining: number): Color {
  if (remaining < 10) return Color.Red;
  if (remaining < 50) return Color.Yellow;
  return Color.Green;
}

function formatWindowDuration(minutes: number | null): string | undefined {
  if (!minutes) return undefined;
  if (minutes % (24 * 60) === 0) return `${minutes / (24 * 60)}-day limit`;
  if (minutes % 60 === 0) return `${minutes / 60}-hour limit`;
  return `${minutes}-minute limit`;
}

function formatResetDate(timestampSeconds: number): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestampSeconds * 1000));
}

function formatExpirationDate(timestampSeconds: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(timestampSeconds * 1000));
}

function formatTokens(tokens: number | null): string {
  if (tokens === null) return "Unavailable";
  return `${formatCompactTokens(tokens)} tokens`;
}
