import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorEmptyView, runUniGetAction } from "./components/ErrorEmptyView";
import { PackageDetailView } from "./components/PackageDetailView";
import { PackageVersionsView } from "./components/PackageVersionsView";
import {
  downloadPackage,
  fetchManagersList,
  installPackage,
  openUniGetUIWindow,
  searchPackages,
  showPackageInApp,
} from "./lib/client";
import {
  buildUniquePackageKeys,
  formatConnectionBadge,
  formatManagerLabel,
  getManagerColor,
  modShortcut,
} from "./lib/format";
import type { PackageRecord } from "./lib/types";

export default function SearchPackagesCommand(props: LaunchProps) {
  const [searchText, setSearchText] = useState(props.fallbackText ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState((props.fallbackText ?? "").trim());
  const [selectedManager, setSelectedManager] = useState("all");

  const managersAbortable = useRef<AbortController | undefined>(undefined);
  const searchAbortable = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    const trimmed = searchText.trim();
    const timer = setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const { data: managersData } = usePromise(
    async () => {
      const signal = managersAbortable.current?.signal;
      return fetchManagersList(signal);
    },
    [],
    {
      abortable: managersAbortable,
      onError: () => {
        // Non-blocking manager list for filter dropdown; primary search surfaces connection errors
      },
    },
  );

  const readyManagers = useMemo(() => {
    return (managersData ?? [])
      .filter((m) => m.enabled && m.ready)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [managersData]);

  const activeQuery = debouncedQuery.length >= 2 ? debouncedQuery : "";
  const queryKey = `${selectedManager}::${activeQuery}`;
  const [scopedSearchError, setScopedSearchError] = useState<{ key: string; error: Error } | null>(null);
  const lastThrownRef = useRef<{ key: string; error: Error } | null>(null);

  const {
    data: searchResult,
    error: rawSearchError,
    isLoading: isSearching,
    revalidate,
  } = usePromise(
    async (key: string, query: string, manager: string) => {
      const signal = searchAbortable.current?.signal;
      try {
        const result = await searchPackages(query, manager, signal);
        return { key, ...result };
      } catch (err) {
        const normalized = err instanceof Error ? err : new Error(String(err));
        if (normalized.name !== "AbortError") {
          lastThrownRef.current = { key, error: normalized };
        }
        throw normalized;
      }
    },
    [queryKey, activeQuery, selectedManager],
    {
      execute: activeQuery.length >= 2,
      abortable: searchAbortable,
      failureToastOptions: {
        title: "Package Search Failed",
      },
      onData: (result) => {
        setScopedSearchError((prev) => (prev?.key === result.key ? null : prev));
      },
    },
  );

  useEffect(() => {
    if (rawSearchError && lastThrownRef.current?.error === rawSearchError) {
      setScopedSearchError(lastThrownRef.current);
    }
  }, [rawSearchError]);

  const searchError = scopedSearchError?.key === queryKey ? scopedSearchError.error : undefined;

  const isCurrentResult = searchResult?.key === queryKey;
  const packages = useMemo(() => (isCurrentResult ? searchResult.packages : []), [isCurrentResult, searchResult]);
  const itemKeys = useMemo(() => buildUniquePackageKeys(packages), [packages]);
  const isDebouncing = searchText.trim().length >= 2 && searchText.trim() !== debouncedQuery;
  const isLoading = isDebouncing || (activeQuery.length >= 2 && isSearching);

  const handleInstall = async (pkg: PackageRecord, elevated = false) => {
    await runUniGetAction({
      loadingTitle: `Queuing install for ${pkg.name}...`,
      successTitle: "Install Queued",
      successMessage: (res) => res.message || `${pkg.name} queued in UniGetUI`,
      failureTitle: `Failed to Install ${pkg.name}`,
      action: () => installPackage(pkg, { elevated }),
    });
  };

  const handleDownload = async (pkg: PackageRecord) => {
    await runUniGetAction({
      loadingTitle: `Starting installer download for ${pkg.name}...`,
      successTitle: "Download Queued",
      successMessage: (res) => res.message || `Downloading ${pkg.name} installer`,
      failureTitle: `Failed to Download ${pkg.name}`,
      action: () => downloadPackage(pkg),
    });
  };

  const handleShowInApp = async (pkg?: PackageRecord) => {
    await runUniGetAction({
      loadingTitle: "Opening UniGetUI...",
      successTitle: "Opened in UniGetUI",
      failureTitle: "Failed to Open UniGetUI",
      action: () => (pkg ? showPackageInApp(pkg) : openUniGetUIWindow("discover")),
    });
  };

  return (
    <List
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
      throttle={false}
      searchBarPlaceholder="Search packages (2+ characters)..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Package Manager" value={selectedManager} onChange={setSelectedManager}>
          <List.Dropdown.Item title="All Ready Managers" value="all" />
          {readyManagers.length > 0 && (
            <List.Dropdown.Section title="Package Managers">
              {readyManagers.map((mgr) => (
                <List.Dropdown.Item key={mgr.name} title={mgr.displayName} value={mgr.name} />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {activeQuery.length < 2 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search UniGetUI Packages"
          description="Type at least 2 characters to search WinGet, Scoop, Chocolatey, Homebrew, npm, Cargo, Pip, and other enabled managers."
          actions={
            <ActionPanel>
              <Action title="Open UniGetUI Discover" icon={Icon.AppWindow} onAction={() => handleShowInApp()} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : searchError && packages.length === 0 ? (
        <ErrorEmptyView error={searchError} onRetry={revalidate} />
      ) : packages.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Matching Packages"
          description={`No packages matched "${activeQuery}"${selectedManager !== "all" ? ` in ${formatManagerLabel(selectedManager)}` : ""}.`}
          actions={
            <ActionPanel>
              <Action title="Retry Search" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open UniGetUI Discover" icon={Icon.AppWindow} onAction={() => handleShowInApp()} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={`Results for "${activeQuery}" (${packages.length})`}
          subtitle={isCurrentResult ? formatConnectionBadge(searchResult.connection) : ""}
        >
          {packages.map((pkg, index) => {
            const itemId = itemKeys[index];
            const accessories: List.Item.Accessory[] = [];
            if (pkg.version) {
              accessories.push({ text: pkg.version });
            }
            accessories.push({
              tag: {
                value: formatManagerLabel(pkg.manager),
                color: getManagerColor(pkg.manager),
              },
            });
            if (pkg.source && pkg.source.toLowerCase() !== pkg.manager.toLowerCase()) {
              accessories.push({ tag: { value: pkg.source, color: Color.SecondaryText } });
            }

            return (
              <List.Item
                key={itemId}
                id={itemId}
                icon={{ source: Icon.Box, tintColor: getManagerColor(pkg.manager) }}
                title={pkg.name}
                subtitle={pkg.id}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Inspect">
                      <Action.Push
                        title="View Package Details"
                        icon={Icon.Info}
                        target={<PackageDetailView pkg={pkg} context="search" />}
                      />
                      <Action.CopyToClipboard
                        title="Copy Package ID"
                        content={pkg.id}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action.Push
                        title="Browse Installable Versions"
                        icon={Icon.Tag}
                        shortcut={modShortcut([], "v")}
                        target={<PackageVersionsView pkg={pkg} />}
                      />
                      <Action title="Show in UniGetUI" icon={Icon.AppWindow} onAction={() => handleShowInApp(pkg)} />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Install">
                      <Action
                        title="Install Package"
                        icon={Icon.Download}
                        shortcut={modShortcut([], "i")}
                        onAction={() => handleInstall(pkg, false)}
                      />
                      <Action
                        title="Install Package as Administrator"
                        icon={Icon.Shield}
                        shortcut={modShortcut(["shift"], "i")}
                        onAction={() => handleInstall(pkg, true)}
                      />
                      <Action
                        title="Download Installer"
                        icon={Icon.SaveDocument}
                        onAction={() => handleDownload(pkg)}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section>
                      {pkg.version && <Action.CopyToClipboard title="Copy Version" content={pkg.version} />}
                      <Action
                        title="Retry Search"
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
