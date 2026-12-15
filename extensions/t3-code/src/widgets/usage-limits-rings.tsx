import { Color, getPreferenceValues, Widget } from "@raycast/api";
import {
  filterAndSortGroups,
  filterAndSortWindows,
  isReadingStale,
  limitColor,
  tightestWindowOf,
} from "../usage-limits-data";
import {
  groupTooltip,
  MAX_WIDGET_ITEMS,
  UsageLimitsWidgetActions,
  useUsageLimitsWidget,
  widgetEmptyState,
  windowTooltip,
} from "./shared";

const DRIVER_COLORS: Record<string, Color> = {
  claudeAgent: Color.Orange,
  claude: Color.Orange,
  codex: Color.Green,
  cursor: Color.Blue,
  antigravity: Color.Purple,
  grok: Color.Magenta,
  opencode: Color.Yellow,
};

export default function UsageLimitsRingsWidget() {
  const prefs = getPreferenceValues<Preferences.Widgets.UsageLimitsRings>();
  const showRemaining = prefs.displayMode !== "used";
  const grouping = prefs.grouping ?? "by-provider";
  const colorMode = prefs.colorMode ?? "provider";
  const sortOrder = prefs.sortOrder ?? "lowest-remaining";
  const providerFilter = prefs.providerFilter?.trim() ?? "";

  const {
    data,
    error,
    refreshError,
    warnings,
    isLoading,
    refreshFresh,
    unreachable,
    now,
  } = useUsageLimitsWidget();

  const allGroups = data?.groups ?? [];
  const allWindows = data?.windows ?? [];
  const hasAnyData = allWindows.length > 0;
  const empty = widgetEmptyState(
    hasAnyData ? undefined : error,
    hasAnyData,
    providerFilter.length > 0,
  );

  const groups = filterAndSortGroups(allGroups, {
    providerFilter,
    sortOrder,
  }).slice(0, MAX_WIDGET_ITEMS);

  const windows = filterAndSortWindows(allWindows, {
    providerFilter,
    sortOrder,
  }).slice(0, MAX_WIDGET_ITEMS);

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <UsageLimitsWidgetActions
          unreachable={unreachable}
          hasData={hasAnyData}
          onRefresh={refreshFresh}
        />
      }
    >
      {grouping === "by-provider"
        ? groups.map((group) => {
            const tightest = tightestWindowOf(group);
            if (!tightest) {
              return null;
            }
            const pct = showRemaining
              ? tightest.remainingPercent
              : tightest.usedPercent;
            const color =
              colorMode === "provider"
                ? (DRIVER_COLORS[group.driver] ??
                  limitColor(tightest.usedPercent))
                : limitColor(tightest.usedPercent);

            return (
              <Widget.Stats.Item
                key={group.key}
                id={group.key}
                title={group.shortName}
                value={`${pct}%`}
                fraction={Math.min(1, Math.max(0, pct / 100))}
                color={color}
                isStale={
                  Boolean(refreshError) || isReadingStale(group.checkedAt, now)
                }
                tooltip={groupTooltip(group, showRemaining, now, warnings)}
              />
            );
          })
        : windows.map((win) => {
            const pct = showRemaining ? win.remainingPercent : win.usedPercent;
            const color =
              colorMode === "provider"
                ? (DRIVER_COLORS[win.driver] ?? limitColor(win.usedPercent))
                : limitColor(win.usedPercent);

            return (
              <Widget.Stats.Item
                key={win.id}
                id={win.id}
                title={win.ultraShortTitle}
                value={`${pct}%`}
                fraction={Math.min(1, Math.max(0, pct / 100))}
                color={color}
                isStale={
                  Boolean(refreshError) || isReadingStale(win.checkedAt, now)
                }
                tooltip={windowTooltip(win, now, warnings)}
              />
            );
          })}
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
    </Widget.Stats>
  );
}
