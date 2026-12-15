import { getPreferenceValues, Widget } from "@raycast/api";
import {
  filterAndSortGroups,
  filterAndSortWindows,
  formatResetsIn,
  isReadingStale,
  limitColor,
  providerBucketSummary,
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

export default function UsageLimitsGaugesWidget() {
  const prefs = getPreferenceValues<Preferences.Widgets.UsageLimitsGauges>();
  const showRemaining = prefs.displayMode !== "used";
  const variant =
    prefs.gaugeVariant === "dial"
      ? Widget.Gauges.Variant.Dial
      : Widget.Gauges.Variant.Ring;
  const grouping = prefs.grouping ?? "by-provider";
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
    <Widget.Gauges
      isLoading={isLoading}
      variant={variant}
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
            return (
              <Widget.Gauges.Item
                key={group.key}
                id={group.key}
                title={group.shortName}
                subtitle={providerBucketSummary(group, showRemaining)}
                value={`${pct}%`}
                fraction={Math.min(1, Math.max(0, pct / 100))}
                color={limitColor(tightest.usedPercent)}
                isStale={
                  Boolean(refreshError) || isReadingStale(group.checkedAt, now)
                }
                tooltip={groupTooltip(group, showRemaining, now, warnings)}
              />
            );
          })
        : windows.map((item) => {
            const pct = showRemaining
              ? item.remainingPercent
              : item.usedPercent;
            const resets = formatResetsIn(item.resetsAt, now);
            const subtitle = [
              item.label,
              resets
                ? resets === "resets now" || resets === "reset passed"
                  ? resets
                  : `resets ${resets}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ");

            return (
              <Widget.Gauges.Item
                key={item.id}
                id={item.id}
                title={item.ultraShortTitle}
                subtitle={subtitle || undefined}
                value={`${pct}%`}
                fraction={Math.min(1, Math.max(0, pct / 100))}
                color={limitColor(item.usedPercent)}
                isStale={
                  Boolean(refreshError) || isReadingStale(item.checkedAt, now)
                }
                tooltip={windowTooltip(item, now, warnings)}
              />
            );
          })}
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
    </Widget.Gauges>
  );
}
