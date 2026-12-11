import { Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import {
  buildCompactRowGroups,
  filterAndSortGroups,
  filterAndSortWindows,
  formatShortReset,
  isReadingStale,
  limitColor,
  progressIconFor,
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

export default function UsageLimitsListWidget() {
  const prefs = getPreferenceValues<Preferences.Widgets.UsageLimitsList>();
  const layout =
    prefs.layout === "tiles"
      ? Widget.List.Layout.Tiles
      : Widget.List.Layout.Rows;
  const showRemaining = prefs.displayMode !== "used";
  const grouping = prefs.grouping ?? "by-provider";
  const sortOrder = prefs.sortOrder ?? "lowest-remaining";
  const showReset = prefs.showReset !== false;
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

  const tileGroups = filterAndSortGroups(allGroups, {
    providerFilter,
    sortOrder,
  }).slice(0, MAX_WIDGET_ITEMS);

  const compactRows = buildCompactRowGroups(allGroups, {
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
      {isTiles
        ? tileGroups.map((group) => {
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

            const accessories: Widget.Accessory[] = [
              {
                text: {
                  value: showRemaining
                    ? `${tightestPct}% left`
                    : `${tightestPct}%`,
                  color,
                },
                tooltip,
              },
            ];
            if (reset) {
              accessories.push({ text: reset, tooltip });
            }
            if (refreshError) {
              accessories.push({
                icon: { source: Icon.ExclamationMark, tintColor: Color.Red },
                tooltip,
              });
            } else if (stale) {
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
                subtitle={group.name}
                title={providerBucketSummary(group, showRemaining, 4)}
                accessories={accessories}
              />
            );
          })
        : grouping === "by-provider"
          ? compactRows.map((row) => {
              const tightestPct = showRemaining
                ? row.tightest.remainingPercent
                : row.tightest.usedPercent;
              const tightestColor = limitColor(row.tightest.usedPercent);
              const stale = isReadingStale(row.checkedAt, now);
              const reset = showReset
                ? formatShortReset(row.tightest.resetsAt, now)
                : null;
              const tooltip = groupTooltip(
                row.sourceGroup,
                showRemaining,
                now,
                warnings,
              );

              const accessories: Widget.Accessory[] = row.buckets
                .slice(0, 3)
                .map((bucket) => {
                  const pct = showRemaining
                    ? bucket.remainingPercent
                    : bucket.usedPercent;
                  return {
                    text: {
                      value: `${bucket.label} ${pct}%`,
                      color: limitColor(bucket.usedPercent),
                    },
                    tooltip: windowTooltip(bucket.window, now, warnings),
                  };
                });

              if (reset && row.buckets.length <= 2) {
                accessories.push({ text: reset, tooltip });
              }
              if (stale) {
                accessories.push({ icon: Icon.Clock, tooltip });
              }

              return (
                <Widget.List.Item
                  key={row.key}
                  id={row.key}
                  icon={{
                    value: progressIconFor(tightestPct / 100, tightestColor),
                    tooltip,
                  }}
                  title={row.title}
                  accessories={accessories}
                />
              );
            })
          : windows.map((win) => {
              const pct = showRemaining
                ? win.remainingPercent
                : win.usedPercent;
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
