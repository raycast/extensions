import { getPreferenceValues, Widget } from "@raycast/api";
import {
  filterAndSortGroups,
  formatCheckedAgo,
  formatResetsIn,
  isReadingStale,
  tightestWindowOf,
} from "../usage-limits-data";
import {
  UsageLimitsWidgetActions,
  useUsageLimitsWidget,
  widgetEmptyState,
} from "./shared";

const MAX_STATUS_PROVIDERS = 4;

export default function UsageLimitsStatusWidget() {
  const prefs = getPreferenceValues<Preferences.Widgets.UsageLimitsStatus>();
  const showRemaining = prefs.displayMode !== "used";
  const providerFilter = prefs.providerFilter?.trim() ?? "";

  const {
    data,
    error,
    refreshError,
    isLoading,
    refreshFresh,
    unreachable,
    now,
  } = useUsageLimitsWidget();

  const allGroups = data?.groups ?? [];
  const serverWarnings = data?.warnings ?? [];
  const hasAnyData = (data?.windows.length ?? 0) > 0;

  const groups = filterAndSortGroups(allGroups, {
    providerFilter,
    sortOrder: "lowest-remaining",
  });

  if (groups.length === 0) {
    const empty = widgetEmptyState(
      hasAnyData ? undefined : error,
      hasAnyData,
      providerFilter.length > 0,
    );
    return (
      <Widget.Status
        isLoading={isLoading}
        title={empty.title}
        subtitle={empty.subtitle}
        actions={
          <UsageLimitsWidgetActions
            unreachable={unreachable}
            hasData={hasAnyData}
            onRefresh={refreshFresh}
          />
        }
      />
    );
  }

  const shown = groups.slice(0, MAX_STATUS_PROVIDERS);
  const overflow = groups.length - shown.length;
  const parts = shown.map((group) => {
    const tightest = tightestWindowOf(group);
    const pct = tightest
      ? showRemaining
        ? tightest.remainingPercent
        : tightest.usedPercent
      : 0;
    return `${group.shortName} ${pct}%`;
  });
  const headline =
    overflow > 0 ? `${parts.join(" · ")} · +${overflow}` : parts.join(" · ");

  const soonestResetMs = groups
    .flatMap((group) => group.windows)
    .map((win) => (win.resetsAt ? Date.parse(win.resetsAt) : NaN))
    .filter((ts) => Number.isFinite(ts) && ts > now)
    .sort((a, b) => a - b)[0];

  const totalWindows = groups.reduce((sum, g) => sum + g.windows.length, 0);
  const nextReset = soonestResetMs
    ? formatResetsIn(new Date(soonestResetMs).toISOString(), now)
    : null;
  const savedAge = data?.fetchedAt
    ? formatCheckedAgo(data.fetchedAt, now)
    : null;
  const anyStale = groups.some((group) => isReadingStale(group.checkedAt, now));
  const errorNotice = refreshError
    ? unreachable
      ? savedAge
        ? `T3 Code offline (saved ${savedAge})`
        : "T3 Code offline"
      : savedAge
        ? `Refresh failed (saved ${savedAge})`
        : "Refresh failed"
    : serverWarnings.length > 0
      ? `${serverWarnings.length} ${serverWarnings.length === 1 ? "server" : "servers"} offline`
      : anyStale && savedAge
        ? `updated ${savedAge}`
        : null;
  const subtitle = [
    errorNotice,
    `${totalWindows} ${totalWindows === 1 ? "limit" : "limits"} · ${groups.length} ${groups.length === 1 ? "provider" : "providers"}`,
    nextReset
      ? nextReset === "resets now"
        ? "resets now"
        : `next reset ${nextReset}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Widget.Status
      isLoading={isLoading}
      title={headline}
      subtitle={subtitle}
      actions={
        <UsageLimitsWidgetActions
          unreachable={unreachable}
          hasData={hasAnyData}
          onRefresh={refreshFresh}
        />
      }
    />
  );
}
