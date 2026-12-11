import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { getProgressIcon, useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { errorMessage, launchApp } from "./t3";
import { ErrorView } from "./thread-list";
import {
  formatCheckedAgo,
  formatResetsIn,
  isReadingStale,
  limitColor,
  LimitPace,
  LimitProviderGroup,
  LimitWindowItem,
  loadAllUsageLimits,
} from "./usage-limits-data";

function paceAccessory(pace: LimitPace | null): List.Item.Accessory | null {
  if (pace === "ahead") {
    return {
      icon: { source: Icon.ArrowUp, tintColor: Color.Orange },
      tooltip: "Ahead of pace: spending faster than the window elapses",
    };
  }
  if (pace === "under") {
    return {
      icon: { source: Icon.ArrowDown, tintColor: Color.Green },
      tooltip: "Under pace: headroom left for the rest of the window",
    };
  }
  if (pace === "on") {
    return {
      icon: { source: Icon.Minus, tintColor: Color.SecondaryText },
      tooltip: "On pace with the window",
    };
  }
  return null;
}

function formatSummaryClipboard(
  groups: LimitProviderGroup[],
  now: number,
): string {
  return groups
    .map((group) => {
      const header = group.plan ? `${group.name} (${group.plan})` : group.name;
      if (group.windows.length === 0) {
        return `${header}: ${group.notice ?? "No limits reported"}`;
      }
      const lines = group.windows.map((win) => {
        const resets = formatResetsIn(win.resetsAt, now);
        const suffix = resets
          ? resets === "resets now" || resets === "reset passed"
            ? ` · ${resets}`
            : ` · resets ${resets}`
          : "";
        return `  - ${win.label}: ${win.remainingPercent}% left (${win.usedPercent}% used)${suffix}`;
      });
      return [header, ...lines].join("\n");
    })
    .join("\n\n");
}

function formatWindowClipboard(win: LimitWindowItem, now: number): string {
  const resets = formatResetsIn(win.resetsAt, now);
  const resetText = resets
    ? resets === "resets now" || resets === "reset passed"
      ? ` · ${resets}`
      : ` · resets ${resets}`
    : "";
  return `${win.providerName} · ${win.label}: ${win.remainingPercent}% left (${win.usedPercent}% used)${resetText}`;
}

function sectionSubtitle(group: LimitProviderGroup, now: number): string {
  const parts = [
    group.sourceLabel,
    group.plan,
    group.email ?? group.accountLabel,
    group.environmentLabel,
    group.resetCredits && group.resetCredits.availableCount > 0
      ? `${group.resetCredits.availableCount} reset ${group.resetCredits.availableCount === 1 ? "credit" : "credits"}`
      : undefined,
    isReadingStale(group.checkedAt, now)
      ? `checked ${formatCheckedAgo(group.checkedAt, now)}`
      : undefined,
  ].filter(Boolean);
  return parts.join(" · ");
}

async function openT3WithToast(): Promise<void> {
  try {
    await launchApp();
  } catch (launchError) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open T3 Code",
      message: errorMessage(launchError),
    });
  }
}

export default function UsageLimitsCommand() {
  const [providerFilter, setProviderFilter] = useState("all");
  const [showUsed, setShowUsed] = useState(false);
  const forceFreshRef = useRef(false);

  const { data, error, isLoading, revalidate } = useCachedPromise(
    async () => {
      const fresh = forceFreshRef.current;
      forceFreshRef.current = false;
      return loadAllUsageLimits({
        refresh: true,
        fresh,
        budgetMs: 18_000,
        bypassCache: true,
      });
    },
    [],
    {
      keepPreviousData: true,
      onData: (snapshot) => {
        if (snapshot.warnings.length > 0) {
          void showToast({
            style: Toast.Style.Failure,
            title: "Some T3 servers could not be reached",
            message: snapshot.warnings.join("\n"),
          });
        }
      },
    },
  );

  const groups = useMemo(() => data?.groups ?? [], [data?.groups]);

  // Reset the dropdown filter if a previously selected provider disappears on refresh.
  useEffect(() => {
    if (
      providerFilter !== "all" &&
      !groups.some((group) => group.key === providerFilter)
    ) {
      setProviderFilter("all");
    }
  }, [groups, providerFilter]);

  if (error && groups.length === 0) {
    return (
      <ErrorView
        error={error}
        onRetry={() => {
          forceFreshRef.current = true;
          revalidate();
        }}
      />
    );
  }

  const now = Date.now();
  const activeFilter =
    providerFilter === "all" ||
    groups.some((group) => group.key === providerFilter)
      ? providerFilter
      : "all";
  const visibleGroups =
    activeFilter === "all"
      ? groups
      : groups.filter((group) => group.key === activeFilter);

  const refreshFresh = () => {
    forceFreshRef.current = true;
    revalidate();
  };

  const commonActions = (
    <>
      <Action
        title="Refresh Limits"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refreshFresh}
      />
      <Action
        title={showUsed ? "Show Remaining (% Left)" : "Show Used (% Used)"}
        icon={Icon.Switch}
        shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
        onAction={() => setShowUsed((prev) => !prev)}
      />
      <Action
        title="Open T3 Code"
        icon={Icon.AppWindow}
        shortcut={Keyboard.Shortcut.Common.Open}
        onAction={openT3WithToast}
      />
      <Action.CopyToClipboard
        title="Copy All Limits Summary"
        content={formatSummaryClipboard(visibleGroups, now)}
        shortcut={Keyboard.Shortcut.Common.Copy}
      />
      <Action
        title="Open Extension Preferences"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
    </>
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter AI providers or limit windows..."
      searchBarAccessory={
        groups.length > 1 ? (
          <List.Dropdown
            tooltip="Filter by provider"
            value={activeFilter}
            onChange={setProviderFilter}
          >
            <List.Dropdown.Item title="All Providers" value="all" />
            {groups.map((group) => (
              <List.Dropdown.Item
                key={group.key}
                title={
                  group.environmentLabel
                    ? `${group.name} (${group.environmentLabel})`
                    : group.name
                }
                value={group.key}
              />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {!isLoading && visibleGroups.length === 0 ? (
        <List.EmptyView
          icon={Icon.Gauge}
          title="No AI Usage Limits"
          description="Sign in to AI providers in T3 Code to inspect their rate limits here."
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      ) : null}

      {visibleGroups.map((group) => (
        <List.Section
          key={group.key}
          title={group.name}
          subtitle={sectionSubtitle(group, now)}
        >
          {group.windows.length === 0 ? (
            <List.Item
              key={`${group.key}:notice`}
              icon={{ source: Icon.Info, tintColor: Color.SecondaryText }}
              title={group.notice ?? "No active limit windows"}
              actions={
                <ActionPanel>
                  {group.externalUsage ? (
                    <Action.OpenInBrowser
                      title={`Open ${group.externalUsage.label}`}
                      url={group.externalUsage.url}
                    />
                  ) : null}
                  {commonActions}
                </ActionPanel>
              }
            />
          ) : (
            group.windows.map((win) => {
              const percent = showUsed ? win.usedPercent : win.remainingPercent;
              const fraction = Math.min(1, Math.max(0, percent / 100));
              const color = limitColor(win.usedPercent);
              const resets = formatResetsIn(win.resetsAt, now);
              const pace = paceAccessory(win.pace);
              const resetTooltip = win.resetsAt
                ? `Resets at ${new Date(win.resetsAt).toLocaleString()}`
                : undefined;

              const accessories: List.Item.Accessory[] = [];
              if (pace) {
                accessories.push(pace);
              }
              if (resets) {
                accessories.push({
                  text: resets,
                  icon: Icon.Clock,
                  tooltip: resetTooltip,
                });
              }
              accessories.push({
                tag: {
                  value: showUsed ? `${percent}% used` : `${percent}% left`,
                  color,
                },
                tooltip: `${win.remainingPercent}% left · ${win.usedPercent}% used`,
              });

              return (
                <List.Item
                  key={win.id}
                  icon={getProgressIcon(fraction, color)}
                  title={win.label}
                  subtitle={
                    win.resetCredits && win.resetCredits.availableCount > 0
                      ? `${win.resetCredits.availableCount} reset ${win.resetCredits.availableCount === 1 ? "credit" : "credits"}`
                      : undefined
                  }
                  keywords={[
                    win.providerName,
                    win.driver,
                    win.plan ?? "",
                    win.email ?? "",
                    win.accountLabel ?? "",
                    win.kind,
                  ]}
                  accessories={accessories}
                  actions={
                    <ActionPanel>
                      <Action.CopyToClipboard
                        title="Copy Window Status"
                        content={formatWindowClipboard(win, now)}
                      />
                      <Action
                        title="Refresh Limits"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={refreshFresh}
                      />
                      {win.externalUsage ? (
                        <Action.OpenInBrowser
                          title={`Open ${win.externalUsage.label}`}
                          url={win.externalUsage.url}
                        />
                      ) : null}
                      <Action
                        title={
                          showUsed
                            ? "Show Remaining (% Left)"
                            : "Show Used (% Used)"
                        }
                        icon={Icon.Switch}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
                        onAction={() => setShowUsed((prev) => !prev)}
                      />
                      <Action
                        title="Open T3 Code"
                        icon={Icon.AppWindow}
                        shortcut={Keyboard.Shortcut.Common.Open}
                        onAction={openT3WithToast}
                      />
                      <Action.CopyToClipboard
                        title="Copy All Limits Summary"
                        content={formatSummaryClipboard(visibleGroups, now)}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action
                        title="Open Extension Preferences"
                        icon={Icon.Gear}
                        onAction={openExtensionPreferences}
                      />
                    </ActionPanel>
                  }
                />
              );
            })
          )}
        </List.Section>
      ))}
    </List>
  );
}
