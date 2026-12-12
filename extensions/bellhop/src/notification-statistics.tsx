import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { installedApplications, applicationName } from "./applications.ts";
import { loadStatistics, resetStatistics } from "./statistics.ts";
import {
  periodTotals,
  totalCount,
  windowDays,
  type Period,
} from "./lib/statistics.ts";
import { activityContent, breakdownContent, timeAgo } from "./lib/insights.ts";
import { identifierKey } from "./lib/identifiers.ts";
import { showDetailed } from "./summary-panel.ts";
import ShowLastClear from "./show-last-clear.ts";

const periods: Record<Period, string> = {
  all: "Since Reset",
  today: "Today",
  week: "Last 7 Days",
  month: "Last 30 Days",
};

/**
 * Review local counts and trends. The only destructive action here is an explicitly
 * confirmed statistics reset.
 */
export default function Command(): React.JSX.Element {
  const [period, setPeriod] = useState<Period>("all");
  const { data, isLoading, revalidate, error } = usePromise(async () => {
    const [stats, apps] = await Promise.all([
      loadStatistics(),
      installedApplications(),
    ]);
    return {
      stats,
      apps,
      names: new Map([...apps].map(([key, app]) => [key, app.name])),
    };
  });
  const enabled = getPreferenceValues<Preferences>().statistics !== false;
  const totals = data
    ? periodTotals(data.stats, period)
    : { counts: [], runs: 0 };
  const total = totalCount(totals.counts);
  const range = period === "month" ? "month" : "week";
  const span = range === "month" ? 30 : 7;
  const days = data ? windowDays(data.stats, span) : [];
  const recent = days.reduce((sum, day) => sum + totalCount(day.counts), 0);
  const hasSeries = days.some((day) => day.runs > 0);
  const hasBreakdown = total > 0 && (period === "all" || period === "today");
  /**
   * Display recorded counts without manufacturing dates for data from older
   * installations.
   */
  async function breakdown(identifier?: string): Promise<void> {
    if (data)
      await showDetailed(
        breakdownContent(
          totals,
          data.names,
          period === "all" ? "Since reset" : "Today",
          identifier,
        ),
      );
  }

  /**
   * Erase just the statistics document, after confirmation, without changing
   * notification stores or filters.
   */
  async function reset(): Promise<void> {
    if (
      !(await confirmAlert({
        title: "Reset notification statistics?",
        message:
          "All local counts, recent activity, the last result and timings will be erased.",
        primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    try {
      await resetStatistics();
      await showToast({
        title: "Statistics reset",
        style: Toast.Style.Success,
      });
      revalidate();
    } catch (reason) {
      await showFailureToast(reason, { title: "Could not reset statistics" });
    }
  }

  /**
   * Render all apps or one sender over the chosen local date window using the native
   * card.
   */
  async function chart(identifier?: string): Promise<void> {
    if (!data) return;
    const filter =
      identifier === undefined ? undefined : identifierKey(identifier);
    const stats =
      filter === undefined
        ? data.stats
        : {
            ...data.stats,
            days: days.map((day) => ({
              ...day,
              counts: day.counts.filter(
                (row) => identifierKey(row.identifier) === filter,
              ),
            })),
          };
    const content = activityContent(stats, range, data.names);
    if (filter !== undefined && content.series) {
      const active = content.series.points.filter((n) => n > 0).length;
      content.subtitle = `${active} of ${span} days with clears`;
    }
    await showDetailed(content);
  }

  /**
   * Keep the primary action aligned with the selected report and expose the other
   * periods from the same menu.
   */
  function actions(
    identifier?: string,
    focus: "app" | "total" | "chart" | "last" = "app",
  ): React.JSX.Element {
    const last = focus === "last";
    const totalAction = hasBreakdown && (
      <Action
        title="View Breakdown"
        icon={Icon.PieChart}
        onAction={() => breakdown()}
      />
    );
    return (
      <ActionPanel>
        {last && (
          <Action
            title="Show Last Clear"
            icon={Icon.Clock}
            onAction={ShowLastClear}
          />
        )}
        {identifier !== undefined && hasBreakdown && (
          <Action
            title="Show App Breakdown"
            icon={Icon.PieChart}
            onAction={() => breakdown(identifier)}
          />
        )}
        {identifier !== undefined && hasSeries && (
          <Action
            title="Show App Activity"
            icon={Icon.LineChart}
            onAction={() => chart(identifier)}
          />
        )}
        {focus !== "chart" && totalAction}
        {hasSeries && (
          <Action
            title={`View ${span}-Day Activity`}
            icon={Icon.BarChart}
            onAction={() => chart()}
          />
        )}
        {focus === "chart" && totalAction}
        {!last && data?.stats.last && (
          <Action
            title="Show Last Clear"
            icon={Icon.Clock}
            onAction={ShowLastClear}
          />
        )}
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
        <Action
          title="Open Extension Preferences"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
        <Action
          title="Reset Statistics"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={reset}
        />
      </ActionPanel>
    );
  }

  const last = data?.stats.last;
  const summary = Boolean(hasBreakdown || hasSeries || last);
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter cleared apps"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Reporting period"
          value={period}
          onChange={(v) => {
            if (Object.hasOwn(periods, v)) setPeriod(v as Period);
          }}
        >
          {Object.entries(periods).map(([value, title]) => (
            <List.Dropdown.Item key={value} value={value} title={title} />
          ))}
        </List.Dropdown>
      }
    >
      {!isLoading && !summary && !totals.counts.length && (
        <List.EmptyView
          icon={Icon.BarChart}
          title={
            error
              ? "Cannot read statistics"
              : enabled
                ? "No counted notifications yet"
                : "Tracking paused"
          }
          description={
            error
              ? "Reset to start again."
              : "Only database notifications cleared by this extension are counted."
          }
          actions={actions()}
        />
      )}
      {summary && (
        <List.Section
          title="Overview"
          subtitle={enabled ? "Recorded on this Mac" : "Tracking paused"}
        >
          {hasBreakdown && (
            <List.Item
              title={periods[period]}
              subtitle={`${total.toLocaleString()} cleared`}
              icon={{ source: Icon.PieChart, tintColor: Color.Blue }}
              accessories={[
                { text: "View breakdown", icon: Icon.ChevronRight },
              ]}
              actions={actions(undefined, "total")}
            />
          )}
          {hasSeries && (
            <List.Item
              title={`${span}-Day Activity`}
              icon={{ source: Icon.LineChart, tintColor: Color.Blue }}
              subtitle={`${recent.toLocaleString()} cleared`}
              accessories={[{ text: "View chart", icon: Icon.ChevronRight }]}
              actions={actions(undefined, "chart")}
            />
          )}
          {last && (
            <List.Item
              title="Last Clear"
              icon={Icon.Clock}
              subtitle={`${last.apps.length} app${last.apps.length === 1 ? "" : "s"}`}
              accessories={[
                {
                  date: new Date(last.at),
                  tooltip: `Last clear · ${timeAgo(last.at)}`,
                },
              ]}
              actions={actions(undefined, "last")}
            />
          )}
        </List.Section>
      )}
      <List.Section
        title={`${total.toLocaleString()} cleared · ${totals.runs} run${totals.runs === 1 ? "" : "s"}${enabled ? "" : " · Paused"}`}
        subtitle={periods[period]}
      >
        {totals.counts.map((row) => {
          const path = data?.apps.get(identifierKey(row.identifier))?.path;
          const share = total ? (100 * row.notifications) / total : 0;
          return (
            <List.Item
              key={row.identifier || "unknown"}
              title={
                data
                  ? applicationName(data.apps, row.identifier)
                  : row.identifier
              }
              icon={path ? { fileIcon: path } : Icon.Bell}
              keywords={[row.identifier]}
              accessories={[
                {
                  text: String(row.notifications),
                  tooltip: "Counted notifications cleared",
                },
                {
                  tag: {
                    value: share < 1 ? "<1%" : Math.round(share) + "%",
                    color: Color.Blue,
                  },
                  tooltip: "Share of this period",
                },
              ]}
              actions={actions(row.identifier)}
            />
          );
        })}
      </List.Section>
    </List>
  );
}
