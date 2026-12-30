import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  List,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo, useState } from "react";
import { ErrorEmptyView, runUniGetAction } from "./components/ErrorEmptyView";
import { IgnoredUpdatesView } from "./components/IgnoredUpdatesView";
import { PackageDetailPane } from "./components/PackageDetailPane";
import { PackageDetailView } from "./components/PackageDetailView";
import { PackageVersionsView } from "./components/PackageVersionsView";
import { useCachedQuery } from "./lib/cache";
import {
  fetchUpdatesSnapshot,
  getConfigFingerprint,
  ignorePackageUpdates,
  openUniGetUIWindow,
  readClientConfig,
  showPackageInApp,
  updateAllPackages,
  updatePackage,
} from "./lib/client";
import {
  buildUniquePackageKeys,
  formatConnectionBadge,
  formatManagerLabel,
  getManagerColor,
  modShortcut,
} from "./lib/format";
import type { ExtensionPreferences, PackageRecord } from "./lib/types";

export default function SoftwareUpdatesCommand() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const configFingerprint = getConfigFingerprint(readClientConfig());
  const [selectedManager, setSelectedManager] = useState("all");
  const [showDetail, setShowDetail] = useState(Boolean(prefs.showDetailByDefault));
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const { data, error, isLoading, isStale, revalidate } = useCachedQuery({
    cacheKey: `updates:${configFingerprint}`,
    fetcher: (signal) => fetchUpdatesSnapshot(signal),
    failureToastTitle: "Failed to Load Software Updates",
  });

  const updates = data?.updates ?? [];
  const isLegacy = data?.connection.protocol === "legacy-widgets";

  const managers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pkg of updates) {
      const key = pkg.manager.trim();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => formatManagerLabel(a[0]).localeCompare(formatManagerLabel(b[0])));
  }, [updates]);

  const effectiveManager =
    selectedManager === "all" || managers.some(([m]) => m === selectedManager) ? selectedManager : "all";

  const filteredUpdates = useMemo(() => {
    if (effectiveManager === "all") return updates;
    return updates.filter((pkg) => pkg.manager === effectiveManager);
  }, [updates, effectiveManager]);

  const itemKeys = useMemo(() => buildUniquePackageKeys(filteredUpdates), [filteredUpdates]);

  const sectionSubtitle = useMemo(() => {
    const parts: string[] = [];
    if (data?.connection) parts.push(formatConnectionBadge(data.connection));
    if (isStale) parts.push("Cached");
    if (data?.activeOperationCount && data.activeOperationCount > 0) {
      parts.push(`${data.activeOperationCount} running`);
    }
    if (data?.app?.systemRestartPending) {
      parts.push(`Restart pending (${data.app.systemRestartPendingPackages})`);
    }
    if (data?.ignoredCount && data.ignoredCount > 0) {
      parts.push(`${data.ignoredCount} ignored`);
    }
    return parts.join(" · ");
  }, [data, isStale]);

  const handleUpdateOne = async (pkg: PackageRecord, elevated = false) => {
    await runUniGetAction({
      loadingTitle: `Queuing update for ${pkg.name}...`,
      successTitle: "Update Queued",
      successMessage: (res) => res.message || `${pkg.name} queued in UniGetUI`,
      failureTitle: `Failed to Update ${pkg.name}`,
      action: () => updatePackage(pkg, { elevated }),
      onSuccess: () => revalidate(),
    });
  };

  const handleUpdateAll = async (manager?: string) => {
    const targetLabel = manager && manager !== "all" ? formatManagerLabel(manager) : "all package managers";
    const count = manager && manager !== "all" ? updates.filter((p) => p.manager === manager).length : updates.length;
    await runUniGetAction({
      loadingTitle: `Queuing updates for ${targetLabel}...`,
      successTitle: "Updates Queued",
      successMessage: (res) => {
        if (typeof res.queuedCount === "number") {
          return res.queuedCount === 0
            ? "No new updates needed queuing"
            : `Queued ${res.queuedCount} update${res.queuedCount === 1 ? "" : "s"} in UniGetUI`;
        }
        return res.message || `Queued updates for ${targetLabel}`;
      },
      failureTitle: `Failed to Queue Updates for ${targetLabel}`,
      confirm: {
        title: manager && manager !== "all" ? `Update All ${targetLabel} Packages?` : "Update All Available Packages?",
        message: `Queue updates for ${count} package${count === 1 ? "" : "s"} via ${targetLabel}.`,
        primaryTitle: "Update All",
      },
      action: () => updateAllPackages(manager),
      onSuccess: () => revalidate(),
    });
  };

  const handleIgnore = async (pkg: PackageRecord) => {
    await runUniGetAction({
      loadingTitle: `Ignoring updates for ${pkg.name}...`,
      successTitle: "Updates Ignored",
      successMessage: `${pkg.name} added to ignored updates`,
      failureTitle: `Failed to Ignore ${pkg.name}`,
      confirm: {
        title: `Ignore Updates for ${pkg.name}?`,
        message: `Exclude ${pkg.id} (${formatManagerLabel(pkg.manager)}) from UniGetUI update checks.`,
        primaryTitle: "Ignore Updates",
      },
      action: () => ignorePackageUpdates(pkg),
      onSuccess: () => revalidate(),
    });
  };

  const handleShowInApp = async (pkg?: PackageRecord) => {
    await runUniGetAction({
      loadingTitle: "Opening UniGetUI...",
      successTitle: "Opened in UniGetUI",
      failureTitle: "Failed to Open UniGetUI",
      action: () => (pkg ? showPackageInApp(pkg) : openUniGetUIWindow("updates")),
    });
  };

  const handleOpenOperations = async () => {
    try {
      await launchCommand({ name: "operations", type: LaunchType.UserInitiated });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Open Operations & History" });
    }
  };

  const hasErrorWithoutData = Boolean(error && !data);
  const showDetailPane = showDetail && filteredUpdates.length > 0;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetailPane}
      onSelectionChange={setSelectedItemId}
      searchBarPlaceholder="Filter available updates..."
      searchBarAccessory={
        managers.length > 0 ? (
          <List.Dropdown tooltip="Filter by Package Manager" value={effectiveManager} onChange={setSelectedManager}>
            <List.Dropdown.Item title={`All Managers (${updates.length})`} value="all" />
            <List.Dropdown.Section title="Package Managers">
              {managers.map(([mgr, count]) => (
                <List.Dropdown.Item key={mgr} title={`${formatManagerLabel(mgr)} (${count})`} value={mgr} />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {hasErrorWithoutData && error ? (
        <ErrorEmptyView error={error} onRetry={revalidate} showUpdatesShortcut={false} />
      ) : filteredUpdates.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title="Everything Is Up to Date"
          description={
            data?.connection
              ? `Connected to UniGetUI (${formatConnectionBadge(data.connection)}). No pending updates found.`
              : "No pending software updates were reported by UniGetUI."
          }
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open UniGetUI" icon={Icon.AppWindow} onAction={() => handleShowInApp()} />
              {!isLegacy && (
                <Action.Push
                  title="Manage Ignored Updates"
                  icon={Icon.EyeDisabled}
                  target={<IgnoredUpdatesView onChanged={revalidate} />}
                />
              )}
              {!isLegacy && (
                <Action title="Open Operations & History" icon={Icon.Terminal} onAction={handleOpenOperations} />
              )}
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={`Available Updates (${filteredUpdates.length})`} subtitle={sectionSubtitle}>
          {filteredUpdates.map((pkg, index) => {
            const itemId = itemKeys[index];
            const versionDiff =
              pkg.version && pkg.newVersion ? `${pkg.version} → ${pkg.newVersion}` : pkg.newVersion || pkg.version;

            const accessories: List.Item.Accessory[] = [];
            if (pkg.systemRestartPending) {
              accessories.push({
                icon: { source: Icon.RotateClockwise, tintColor: Color.Orange },
                tooltip: "System restart pending",
              });
            }
            if (!showDetailPane) {
              if (versionDiff) {
                const compactDiff = versionDiff.length > 24 && pkg.newVersion ? `→ ${pkg.newVersion}` : versionDiff;
                accessories.push({
                  text: { value: compactDiff, color: Color.Green },
                  tooltip: versionDiff,
                });
              }
              accessories.push({
                tag: {
                  value: formatManagerLabel(pkg.manager),
                  color: getManagerColor(pkg.manager),
                },
              });
            }

            return (
              <List.Item
                key={itemId}
                id={itemId}
                icon={{ source: Icon.ArrowUpCircle, tintColor: Color.Green }}
                title={pkg.name}
                subtitle={showDetailPane ? versionDiff : pkg.id}
                keywords={[
                  pkg.id,
                  pkg.manager,
                  formatManagerLabel(pkg.manager),
                  pkg.source,
                  pkg.version,
                  pkg.newVersion,
                ]}
                accessories={accessories}
                detail={
                  showDetailPane ? (
                    <PackageDetailPane pkg={pkg} isSelected={selectedItemId === itemId} canFetchExtended={!isLegacy} />
                  ) : undefined
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Inspect">
                      {!isLegacy ? (
                        <Action.Push
                          title="View Package Details"
                          icon={Icon.Info}
                          target={<PackageDetailView pkg={pkg} context="updates" onMutated={revalidate} />}
                        />
                      ) : (
                        <Action title="Open in UniGetUI" icon={Icon.AppWindow} onAction={() => handleShowInApp(pkg)} />
                      )}
                      <Action.CopyToClipboard
                        title="Copy Package ID"
                        content={pkg.id}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action
                        title={showDetail ? "Hide Detail Pane" : "Show Detail Pane"}
                        icon={Icon.Sidebar}
                        shortcut={modShortcut(["shift"], "d")}
                        onAction={() => setShowDetail((prev) => !prev)}
                      />
                      {!isLegacy && (
                        <Action.Push
                          title="Browse Installable Versions"
                          icon={Icon.Tag}
                          shortcut={modShortcut([], "v")}
                          target={<PackageVersionsView pkg={pkg} onActionComplete={revalidate} />}
                        />
                      )}
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Update">
                      <Action
                        title="Update Package"
                        icon={Icon.ArrowUpCircle}
                        shortcut={modShortcut([], "u")}
                        onAction={() => handleUpdateOne(pkg, false)}
                      />
                      {!isLegacy && (
                        <Action
                          title="Update Package as Administrator"
                          icon={Icon.Shield}
                          shortcut={modShortcut(["shift"], "u")}
                          onAction={() => handleUpdateOne(pkg, true)}
                        />
                      )}
                      <Action
                        title={`Update All for ${formatManagerLabel(pkg.manager)}`}
                        icon={Icon.Download}
                        onAction={() => handleUpdateAll(pkg.manager)}
                      />
                      <Action
                        title="Update All Packages"
                        icon={Icon.Download}
                        shortcut={modShortcut(["shift"], "a")}
                        onAction={() => handleUpdateAll()}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Manage">
                      {!isLegacy && (
                        <>
                          <Action
                            title="Ignore Updates for Package"
                            icon={Icon.EyeDisabled}
                            onAction={() => handleIgnore(pkg)}
                          />
                          <Action.Push
                            title="Manage Ignored Updates"
                            icon={Icon.List}
                            target={<IgnoredUpdatesView onChanged={revalidate} />}
                          />
                          <Action
                            title="Show in UniGetUI"
                            icon={Icon.AppWindow}
                            onAction={() => handleShowInApp(pkg)}
                          />
                          <Action
                            title="Open Operations & History"
                            icon={Icon.Terminal}
                            shortcut={modShortcut([], "o")}
                            onAction={handleOpenOperations}
                          />
                        </>
                      )}
                      {isLegacy && (
                        <Action title="Open UniGetUI" icon={Icon.AppWindow} onAction={() => handleShowInApp()} />
                      )}
                      <Action
                        title="Refresh"
                        icon={Icon.ArrowClockwise}
                        shortcut={modShortcut([], "r")}
                        onAction={revalidate}
                      />
                      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
