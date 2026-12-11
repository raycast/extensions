import { getPreferenceValues, Icon, Widget } from "@raycast/api";
import {
  filterAndSortGroups,
  filterAndSortWindows,
  formatShortReset,
  isReadingStale,
  limitColor,
  progressIconFor,
  providerBucketSummary,
  providerPercentStrip,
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

export default function UsageLimitsListWidget() {
  const prefs = getPreferenceValues<Preferences.Widgets.UsageLimitsList>();
  const layout =
    prefs.layout === "tiles"
      ? Widget.List.Layout.Tiles
      : Widget.List.Layout.Rows;
  const showRemaining = prefs.displayMode !== "used";
  const grouping = prefs.grouping ?? "all-windows";
  const sortOrder = prefs.sortOrder ?? "lowest-remaining";
  const showReset = prefs.showReset !== false;
  const providerFilter = prefs.providerFilter?.trim() ?? "";

  const { data, error, isLoading, refreshFresh, unreachable, now } =
    useUsageLimitsWidget();

  const allGroups = data?.groups ?? [];
  const allWindows = data?.windows ?? [];
  const warnings = data?.warnings ?? [];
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

  const isTiles = layout === Widget.List.Layout.Tiles;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={layout}
      actions={
        <UsageLimitsWidgetActions
          unreachable={unreachable}
          hasData={hasAnyData}
          onRefresh={refreshFresh}
        />
      }
    >
      {grouping === "by-provider" || isTiles
        ? groups.map((group) => {
            const tightest = tightestWindowOf(group);
            if (!tightest) {
              return null;
            }
            const tightestPct = showRemaining
              ? tightest.remainingPercent
              : tightest.usedPercent;
            const color = limitColor(tightest.usedPercent);
            const stale = isReadingStale(group.checkedAt, now);
            const reset = showReset
              ? formatShortReset(tightest.resetsAt, now)
              : null;
            const tooltip = groupTooltip(group, showRemaining, now, warnings);

            const accessories: Widget.Accessory[] = [];
            if (isTiles) {
              accessories.push({
                text: {
                  value: showRemaining
                    ? `${tightestPct}% left`
                    : `${tightestPct}%`,
                  color,
                },
                tooltip,
              });
              if (reset) {
                accessories.push({ text: reset, tooltip });
              }
            } else {
              accessories.push({
                text: {
                  value: providerPercentStrip(group, showRemaining, 3),
                  color,
                },
                tooltip,
              });
              if (reset && group.windows.length <= 2) {
                accessories.push({ text: reset, tooltip });
              }
            }
            if (stale) {
              accessories.push({ icon: Icon.Clock, tooltip });
            }

            return (
              <Widget.List.Item
                key={group.key}
                id={group.key}
                icon={{
                  value: progressIconFor(tightestPct / 100, color),
                  tooltip,
                }}
                subtitle={isTiles ? group.name : undefined}
                title={
                  isTiles
                    ? providerBucketSummary(group, showRemaining, 4)
                    : group.name
                }
                accessories={accessories}
              />
            );
          })
        : windows.map((win) => {
            const pct = showRemaining ? win.remainingPercent : win.usedPercent;
            const color = limitColor(win.usedPercent);
            const stale = isReadingStale(win.checkedAt, now);
            const reset = showReset
              ? formatShortReset(win.resetsAt, now)
              : null;
            const tooltip = windowTooltip(win, now, warnings);

            const accessories: Widget.Accessory[] = [
              {
                text: { value: `${pct}%`, color },
                tooltip,
              },
            ];
            if (reset) {
              accessories.push({ text: reset, tooltip });
            }
            if (stale) {
              accessories.push({ icon: Icon.Clock, tooltip });
            }

            return (
              <Widget.List.Item
                key={win.id}
                id={win.id}
                icon={{
                  value: progressIconFor(pct / 100, color),
                  tooltip,
                }}
                title={win.ultraShortTitle}
                accessories={accessories}
              />
            );
          })}
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
    </Widget.List>
  );
}
