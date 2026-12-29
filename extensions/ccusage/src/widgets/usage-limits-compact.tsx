import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { getProgressIcon } from "@raycast/utils";
import type { ReactElement } from "react";
import { useClaudeUsageLimits } from "../hooks/useClaudeUsageLimits";
import { showRemainingUsage } from "../preferences";
import type { UsageLimitData } from "../types/usage-types";
import { getLimitRows, getRemainingPercent } from "../utils/limit-rows";
import {
  formatCredits,
  formatRelativeTime,
  formatTimeRemaining,
  formatTimeRemainingFixed,
} from "../utils/usage-limits-formatter";

const USAGE_PAGE_URL = "https://claude.ai/settings/usage";
// Opens the same page in the Claude desktop app. Not one of its documented link formats, so the
// browser page stays in the actions too.
const APP_USAGE_URL = "claude://claude.ai/settings/usage";

type RowAction = "command" | "app" | "web" | "claude" | "refresh";

// Same thresholds as the Usage Limits widget: the text color until a limit starts running out
const warningColor = (utilization: number): Color =>
  utilization >= 90 ? Color.Red : utilization >= 70 ? Color.Yellow : Color.PrimaryText;

// Figure spaces are as wide as a digit, so every row's percent ends in the same place
const padPercent = (value: number): string => `${String(Math.round(value)).padStart(2, "\u2007")}%`;

const rowTitle = (label: string, period: string | null): string =>
  period === null ? label : period === "weekly" ? `7-Day ${label}` : `${label} (${period})`;

export default function UsageLimitsCompact() {
  const { data, error, isLoading, isStale, isRateLimited, isUsageLimitsAvailable, lastFetched, revalidate } =
    useClaudeUsageLimits();
  const remaining = showRemainingUsage();
  const rowAction = (getPreferenceValues<Preferences.Widgets.UsageLimitsCompact>().rowAction ?? "command") as RowAction;
  // A credit-billed account's only limit row is its credit spend, which the extra usage line below
  // already shows with its amounts, so only the rate limit windows are listed here
  const rows = getLimitRows(data).filter((row) => row.key !== "extra_usage");
  // Shown only while extra usage is on, as the last row in place of the title row
  const extra = data?.extra_usage?.is_enabled ? data.extra_usage : undefined;

  const emptyState = isRateLimited
    ? { title: "Rate limited by Anthropic", subtitle: "Usage limits will load after the backoff" }
    : !isUsageLimitsAvailable
      ? { title: "Not signed in to Claude Code", subtitle: "Run claude login to see your usage limits" }
      : { title: "Couldn't load usage limits", subtitle: error?.message };

  // Default order; the Click Action preference moves its action to the front, where a click runs it
  const opens: Record<RowAction, ReactElement> = {
    command: (
      <Action
        key="command"
        title="Open Claude Usage"
        icon={Icon.BarChart}
        onAction={() => launchCommand({ name: "ccusage", type: LaunchType.UserInitiated })}
      />
    ),
    app: <Action.Open key="app" title="Open Usage in Claude" icon={Icon.Gauge} target={APP_USAGE_URL} />,
    web: <Action.OpenInBrowser key="web" title="Open Usage on Claude.ai" url={USAGE_PAGE_URL} />,
    claude: <Action.Open key="claude" title="Open Claude" icon={Icon.AppWindow} target="/Applications/Claude.app" />,
    refresh: <Action key="refresh" title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />,
  };
  const preferred: RowAction[] = [
    rowAction,
    ...(["command", "app", "web", "claude", "refresh"] as const).filter((action) => action !== rowAction),
  ];
  // "Open Claude" targets the macOS app bundle, so Windows does not offer it
  const order = preferred.filter((action) => action !== "claude" || process.platform !== "win32");
  const actions = <ActionPanel>{order.map((action) => opens[action])}</ActionPanel>;

  return (
    <Widget.List isLoading={isLoading} layout="rows" actions={actions}>
      {rows.length > 0 && !extra && (
        <Widget.List.Item
          id="header"
          title="Claude Usage"
          icon={{ source: "claude-mark.svg", tintColor: Color.PrimaryText }}
          actions={actions}
        />
      )}
      {rows.map((row) => {
        const percent = remaining ? getRemainingPercent(row.utilization) : row.utilization;
        const color = warningColor(row.utilization);
        const reset = row.resets_at ? formatTimeRemainingFixed(row.resets_at) : undefined;
        const tooltip = [
          row.resets_at && `Resets in ${formatTimeRemaining(row.resets_at)}`,
          isStale && `Updated ${formatRelativeTime(lastFetched)}`,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <Widget.List.Item
            key={row.key}
            id={row.key}
            title={rowTitle(row.label, row.period)}
            icon={{ value: getProgressIcon(Math.min(1, Math.max(0, percent / 100)), color), tooltip }}
            accessories={[
              ...(reset ? [{ text: reset, tooltip }, { text: { value: "·", color: Color.SecondaryText } }] : []),
              { text: { value: remaining ? `${padPercent(percent)} left` : padPercent(percent), color }, tooltip },
            ]}
            actions={actions}
          />
        );
      })}
      {extra && (
        <ExtraUsageItem
          title={rows.length > 0 ? "Extra Usage" : "Usage Credits"}
          extra={extra}
          remaining={remaining}
          actions={actions}
        />
      )}
      <Widget.EmptyState {...emptyState} />
    </Widget.List>
  );
}

type ExtraUsage = NonNullable<UsageLimitData["extra_usage"]>;

function ExtraUsageItem({
  title,
  extra,
  remaining,
  actions,
}: {
  title: string;
  extra: ExtraUsage;
  remaining: boolean;
  actions: ReactElement;
}) {
  const used = extra.used_credits;
  const limit = extra.monthly_limit;
  const format = (minorUnits: number) =>
    formatCredits(minorUnits, extra.decimal_places ?? undefined, extra.currency ?? undefined);
  // No spend reading yet: show the percentage if the API sent one, rather than $0 used or the whole limit left
  if (used === null) {
    const reported = extra.utilization ?? undefined;
    const percent = reported === undefined ? 0 : remaining ? getRemainingPercent(reported) : reported;
    const color = reported === undefined ? Color.SecondaryText : warningColor(reported);
    const value = reported === undefined ? "Unavailable" : `${Math.round(percent)}%${remaining ? " left" : ""}`;
    const tooltip = "Extra usage spend isn't available yet";
    return (
      <Widget.List.Item
        id="extra-usage"
        title={title}
        icon={{ value: getProgressIcon(Math.min(1, Math.max(0, percent / 100)), color), tooltip }}
        accessories={[{ text: { value, color }, tooltip }]}
        actions={actions}
      />
    );
  }
  const utilization = limit ? (used / limit) * 100 : 0;
  const color = warningColor(utilization);
  const text =
    limit === null
      ? format(used)
      : remaining
        ? `${format(Math.max(0, limit - used))} left`
        : `${format(used)} / ${format(limit)}`;
  const tooltip = limit === null ? `${format(used)} used this month` : `${format(used)} of ${format(limit)} this month`;
  const fill = limit ? (remaining ? 1 - used / limit : used / limit) : 0;
  return (
    <Widget.List.Item
      id="extra-usage"
      title={title}
      icon={{ value: getProgressIcon(Math.min(1, Math.max(0, fill)), color), tooltip }}
      accessories={[{ text: { value: text, color }, tooltip }]}
      actions={actions}
    />
  );
}
