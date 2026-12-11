import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { useMemo, useState } from "react";
import { ErrorEmptyView, runUniGetAction } from "./components/ErrorEmptyView";
import { PackageDetailPane } from "./components/PackageDetailPane";
import { PackageDetailView } from "./components/PackageDetailView";
import { PackageVersionsView } from "./components/PackageVersionsView";
import { useCachedQuery } from "./lib/cache";
import {
  fetchInstalledSnapshot,
  getConfigFingerprint,
  openUniGetUIWindow,
  readClientConfig,
  reinstallPackage,
  repairPackage,
  showPackageInApp,
  uninstallPackage,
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

export default function InstalledPackagesCommand() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const configFingerprint = getConfigFingerprint(readClientConfig());
  const [selectedManager, setSelectedManager] = useState("all");
  const [showDetail, setShowDetail] = useState(Boolean(prefs.showDetailByDefault));
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const { data, error, isLoading, isStale, revalidate } = useCachedQuery({
    cacheKey: `installed:${configFingerprint}`,
    fetcher: (signal) => fetchInstalledSnapshot(signal),
    failureToastTitle: "Failed to Load Installed Packages",
  });

  const packages = data?.packages ?? [];

  const managers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pkg of packages) {
      const key = pkg.manager.trim();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => formatManagerLabel(a[0]).localeCompare(formatManagerLabel(b[0])));
  }, [packages]);

  const effectiveManager =
    selectedManager === "all" || managers.some(([m]) => m === selectedManager) ? selectedManager : "all";

  const filteredPackages = useMemo(() => {
    if (effectiveManager === "all") return packages;
    return packages.filter((pkg) => pkg.manager === effectiveManager);
  }, [packages, effectiveManager]);

  const itemKeys = useMemo(() => buildUniquePackageKeys(filteredPackages), [filteredPackages]);

  const sectionSubtitle = useMemo(() => {
    const parts: string[] = [];
    if (data?.connection) parts.push(formatConnectionBadge(data.connection));
    if (isStale) parts.push("Cached");
    if (data?.app?.systemRestartPending) {
      parts.push(`Restart pending (${data.app.systemRestartPendingPackages})`);
    }
    return parts.join(" · ");
  }, [data, isStale]);

  const handleUpdate = async (pkg: PackageRecord) => {
    await runUniGetAction({
      loadingTitle: `Queuing update for ${pkg.name}...`,
      successTitle: "Update Queued",
      successMessage: (res) => res.message || `${pkg.name} queued in UniGetUI`,
      failureTitle: `Failed to Update ${pkg.name}`,
      action: () => updatePackage(pkg),
      onSuccess: () => revalidate(),
    });
  };

  const handleReinstall = async (pkg: PackageRecord) => {
    await runUniGetAction({
      loadingTitle: `Queuing reinstall for ${pkg.name}...`,
      successTitle: "Reinstall Queued",
      successMessage: (res) => res.message || `${pkg.name} reinstall queued`,
      failureTitle: `Failed to Reinstall ${pkg.name}`,
      confirm: {
        title: `Reinstall ${pkg.name}?`,
        message: `Reinstall ${pkg.id} via ${formatManagerLabel(pkg.manager)}.`,
        primaryTitle: "Reinstall",
      },
      action: () => reinstallPackage(pkg),
      onSuccess: () => revalidate(),
    });
  };

  const handleRepair = async (pkg: PackageRecord) => {
    await runUniGetAction({
      loadingTitle: `Queuing repair for ${pkg.name}...`,
      successTitle: "Repair Queued",
      successMessage: (res) => res.message || `${pkg.name} repair queued`,
      failureTitle: `Failed to Repair ${pkg.name}`,
      confirm: {
        title: `Repair ${pkg.name}?`,
        message: `UniGetUI will uninstall and reinstall ${pkg.id} via ${formatManagerLabel(pkg.manager)}.`,
        primaryTitle: "Repair Package",
        destructive: true,
      },
      action: () => repairPackage(pkg),
      onSuccess: () => revalidate(),
    });
  };

  const handleUninstall = async (pkg: PackageRecord, removeData = false) => {
    await runUniGetAction({
      loadingTitle: `Queuing uninstall for ${pkg.name}...`,
      successTitle: "Uninstall Queued",
      successMessage: (res) => res.message || `${pkg.name} uninstall queued`,
      failureTitle: `Failed to Uninstall ${pkg.name}`,
      confirm: {
        title: removeData ? `Uninstall ${pkg.name} and Remove Data?` : `Uninstall ${pkg.name}?`,
        message: removeData
          ? `Uninstall ${pkg.id} via ${formatManagerLabel(pkg.manager)} and remove application data if supported.`
          : `Uninstall ${pkg.id} via ${formatManagerLabel(pkg.manager)}.`,
        primaryTitle: removeData ? "Uninstall & Remove Data" : "Uninstall",
        destructive: true,
      },
      action: () => uninstallPackage(pkg, { removeData }),
      onSuccess: () => revalidate(),
    });
  };

  const handleShowInApp = async (pkg?: PackageRecord) => {
    await runUniGetAction({
      loadingTitle: "Opening UniGetUI...",
      successTitle: "Opened in UniGetUI",
      failureTitle: "Failed to Open UniGetUI",
      action: () => (pkg ? showPackageInApp(pkg) : openUniGetUIWindow("installed")),
    });
  };

  const hasErrorWithoutData = Boolean(error && !data);
  const showDetailPane = showDetail && filteredPackages.length > 0;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetailPane}
      onSelectionChange={setSelectedItemId}
      searchBarPlaceholder="Filter installed packages..."
      searchBarAccessory={
        managers.length > 0 ? (
          <List.Dropdown tooltip="Filter by Package Manager" value={effectiveManager} onChange={setSelectedManager}>
            <List.Dropdown.Item title={`All Managers (${packages.length})`} value="all" />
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
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : filteredPackages.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Box}
          title="No Installed Packages Found"
          description="UniGetUI did not report any installed packages for the current filter."
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open UniGetUI" icon={Icon.AppWindow} onAction={() => handleShowInApp()} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={`Installed Packages (${filteredPackages.length})`} subtitle={sectionSubtitle}>
          {filteredPackages.map((pkg, index) => {
            const itemId = itemKeys[index];
            const accessories: List.Item.Accessory[] = [];
            if (pkg.systemRestartPending) {
              accessories.push({
                icon: { source: Icon.RotateClockwise, tintColor: Color.Orange },
                tooltip: "System restart pending",
              });
            }
            if (!showDetailPane) {
              if (pkg.isUpgradable && pkg.newVersion) {
                accessories.push({
                  tag: { value: `→ ${pkg.newVersion}`, color: Color.Green },
                  tooltip: `Update available: ${pkg.version} → ${pkg.newVersion}`,
                });
              } else if (pkg.version) {
                accessories.push({ text: pkg.version });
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
                icon={
                  pkg.isUpgradable
                    ? { source: Icon.ArrowUpCircle, tintColor: Color.Green }
                    : { source: Icon.Box, tintColor: Color.SecondaryText }
                }
                title={pkg.name}
                subtitle={showDetailPane ? pkg.version : pkg.id}
                keywords={[
                  pkg.id,
                  pkg.manager,
                  formatManagerLabel(pkg.manager),
                  pkg.source,
                  pkg.version,
                  pkg.reportedScope ?? "",
                ]}
                accessories={accessories}
                detail={
                  showDetailPane ? (
                    <PackageDetailPane pkg={pkg} isSelected={selectedItemId === itemId} canFetchExtended />
                  ) : undefined
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Inspect">
                      <Action.Push
                        title="View Package Details"
                        icon={Icon.Info}
                        target={<PackageDetailView pkg={pkg} context="installed" onMutated={revalidate} />}
                      />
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
                      <Action.Push
                        title="Browse Installable Versions"
                        icon={Icon.Tag}
                        shortcut={modShortcut([], "v")}
                        target={<PackageVersionsView pkg={pkg} onActionComplete={revalidate} />}
                      />
                      <Action title="Show in UniGetUI" icon={Icon.AppWindow} onAction={() => handleShowInApp(pkg)} />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Package Actions">
                      {pkg.isUpgradable && (
                        <Action
                          title="Update Package"
                          icon={Icon.ArrowUpCircle}
                          shortcut={modShortcut([], "u")}
                          onAction={() => handleUpdate(pkg)}
                        />
                      )}
                      <Action
                        title="Reinstall Package"
                        icon={Icon.ArrowClockwise}
                        onAction={() => handleReinstall(pkg)}
                      />
                      {pkg.version && <Action.CopyToClipboard title="Copy Version" content={pkg.version} />}
                      <Action
                        title="Refresh"
                        icon={Icon.ArrowClockwise}
                        shortcut={modShortcut([], "r")}
                        onAction={revalidate}
                      />
                      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Danger Zone">
                      <Action
                        title="Repair Package"
                        icon={Icon.WrenchScrewdriver}
                        style={Action.Style.Destructive}
                        onAction={() => handleRepair(pkg)}
                      />
                      <Action
                        title="Uninstall Package"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => handleUninstall(pkg, false)}
                      />
                      <Action
                        title="Uninstall and Remove Data"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        onAction={() => handleUninstall(pkg, true)}
                      />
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
