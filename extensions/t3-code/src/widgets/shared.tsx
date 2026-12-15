import {
  Action,
  ActionPanel,
  Icon,
  launchCommand,
  LaunchType,
  openCommandPreferences,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { errorMessage, launchApp, T3Error } from "../t3";
import {
  formatCheckedAgo,
  formatResetsIn,
  isReadingStale,
  LimitProviderGroup,
  LimitWindowItem,
  loadAllUsageLimits,
} from "../usage-limits-data";

export const MAX_WIDGET_ITEMS = 12;
const VISIBLE_REFRESH_MS = 60_000;
const WIDGET_BUDGET_MS = 12_000;

export function useUsageLimitsWidget() {
  const modeRef = useRef<"initial" | "tick" | "fresh">("initial");

  const { data, error, isLoading, revalidate } = useCachedPromise(
    async () => {
      const mode = modeRef.current;
      modeRef.current = "initial";
      return loadAllUsageLimits({
        // Periodic visible ticks read T3's latest cached limits without triggering a
        // fresh provider probe storm across multiple mounted widgets.
        refresh: mode !== "tick",
        fresh: mode === "fresh",
        budgetMs: WIDGET_BUDGET_MS,
        bypassCache: mode === "fresh",
      });
    },
    [],
    {
      keepPreviousData: true,
      // Widgets cannot raise toasts automatically during a run; show errors via EmptyState.
      onError: () => undefined,
    },
  );

  useEffect(() => {
    const timer = setInterval(() => {
      modeRef.current = "tick";
      revalidate();
    }, VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  const refreshFresh = () => {
    modeRef.current = "fresh";
    revalidate();
  };

  const refreshError = error ? errorMessage(error) : undefined;
  const warnings = [
    ...(refreshError ? [`Refresh failed: ${refreshError}`] : []),
    ...(data?.warnings ?? []),
  ];

  return {
    data,
    error,
    refreshError,
    warnings,
    isLoading,
    refreshFresh,
    unreachable: error instanceof T3Error && error.kind === "unreachable",
    now: Date.now(),
  };
}

export function widgetEmptyState(
  error: Error | undefined,
  hasAnyData: boolean,
  hasFilter: boolean,
): { title: string; subtitle: string } {
  if (error) {
    if (error instanceof T3Error && error.kind === "unreachable") {
      return {
        title: "T3 Code is not running",
        subtitle: "Launch T3 Code to see live AI limits",
      };
    }
    if (error instanceof T3Error && error.kind === "unauthorized") {
      return {
        title: "T3 Code token rejected",
        subtitle: "Update your Access Token in extension settings",
      };
    }
    return {
      title: "Couldn't load AI limits",
      subtitle: errorMessage(error),
    };
  }
  if (hasAnyData && hasFilter) {
    return {
      title: "No matching providers",
      subtitle: "Adjust the Provider Filter in widget settings",
    };
  }
  return {
    title: "No AI limits reported",
    subtitle: "Connect providers in T3 Code to track their quotas",
  };
}

export function windowTooltip(
  item: LimitWindowItem,
  now: number,
  warnings?: string[],
): string {
  const parts: string[] = [
    `${item.providerName} · ${item.label} (${item.remainingPercent}% left)`,
  ];
  const resets = formatResetsIn(item.resetsAt, now);
  if (resets) {
    parts.push(
      resets === "resets now" || resets === "reset passed"
        ? resets
        : `Resets ${resets}`,
    );
  }
  if (item.pace === "ahead") {
    parts.push("Ahead of pace");
  } else if (item.pace === "under") {
    parts.push("Under pace");
  }
  if (item.resetCredits && item.resetCredits.availableCount > 0) {
    parts.push(
      `${item.resetCredits.availableCount} reset ${item.resetCredits.availableCount === 1 ? "credit" : "credits"}`,
    );
  }
  if (item.environmentLabel) {
    parts.push(item.environmentLabel);
  }
  if (isReadingStale(item.checkedAt, now)) {
    parts.push(`Checked ${formatCheckedAgo(item.checkedAt, now)}`);
  }
  if (warnings && warnings.length > 0) {
    parts.push(...warnings);
  }
  return parts.join(" · ");
}

export function groupTooltip(
  group: LimitProviderGroup,
  showRemaining: boolean,
  now: number,
  warnings?: string[],
): string {
  const lines = group.windows.map((win) => {
    const pct = showRemaining
      ? `${win.remainingPercent}% left`
      : `${win.usedPercent}% used`;
    const resets = formatResetsIn(win.resetsAt, now);
    return `${win.label}: ${pct}${resets ? ` (${resets})` : ""}`;
  });
  const meta = [
    group.sourceLabel,
    group.plan,
    group.email ?? group.accountLabel,
    group.resetCredits && group.resetCredits.availableCount > 0
      ? `${group.resetCredits.availableCount} reset ${group.resetCredits.availableCount === 1 ? "credit" : "credits"}`
      : undefined,
    isReadingStale(group.checkedAt, now)
      ? `checked ${formatCheckedAgo(group.checkedAt, now)}`
      : undefined,
  ].filter(Boolean);
  const header =
    meta.length > 0 ? `${group.name} (${meta.join(" · ")})` : group.name;
  const footer = warnings && warnings.length > 0 ? warnings : [];
  return [header, ...lines, ...footer].join("\n");
}

async function safeLaunchApp(): Promise<void> {
  try {
    await launchApp();
  } catch (launchError) {
    await showFailureToast(launchError, {
      title: "Could not open T3 Code",
    });
  }
}

export function UsageLimitsWidgetActions({
  unreachable,
  hasData,
  onRefresh,
}: {
  unreachable: boolean;
  hasData: boolean;
  onRefresh: () => void;
}) {
  return (
    <ActionPanel>
      {unreachable && !hasData ? (
        <Action
          title="Launch T3 Code"
          icon={Icon.AppWindow}
          onAction={safeLaunchApp}
        />
      ) : (
        <Action
          title="View All AI Limits"
          icon={Icon.Gauge}
          onAction={() =>
            launchCommand({
              name: "usage-limits",
              type: LaunchType.UserInitiated,
            })
          }
        />
      )}
      <Action
        title="Refresh Limits"
        icon={Icon.ArrowClockwise}
        onAction={onRefresh}
      />
      <Action
        title="Open T3 Code"
        icon={Icon.AppWindow}
        onAction={safeLaunchApp}
      />
      <Action
        title="Configure Widget"
        icon={Icon.Gear}
        onAction={openCommandPreferences}
      />
      <Action
        title="Open Extension Preferences"
        icon={Icon.Key}
        onAction={openExtensionPreferences}
      />
    </ActionPanel>
  );
}
