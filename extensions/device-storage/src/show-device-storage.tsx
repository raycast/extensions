import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  Toast,
  environment,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import * as os from "node:os";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getFastStorageSnapshot, openSystemStorageSettings, scanFullStorageSnapshot } from "./storage";
import { isCacheStale, readCachedSnapshot } from "./storage/cache";
import { buildClipboardSummary, formatBytes, formatPercent, formatRelativeTime, getUsageColor } from "./storage/format";
import { StorageCategoryId, StorageSnapshot, UnitSystem } from "./storage/types";
import { buildStorageBarSvgDataUri } from "./ui/storage-bar-svg";

interface ExtensionPreferences {
  unitSystem?: UnitSystem;
  cacheMinutes?: string;
}

function formatDisplayPath(targetPath: string): string {
  const home = os.homedir();
  if (targetPath === home) {
    return "~";
  }
  if (targetPath.startsWith(`${home}/`)) {
    return `~/${targetPath.slice(home.length + 1)}`;
  }
  return targetPath;
}

export default function ShowDeviceStorage() {
  const preferences = getPreferenceValues<ExtensionPreferences>();
  const unitSystem: UnitSystem = preferences.unitSystem ?? "auto";
  const cacheMinutes = Number.parseInt(preferences.cacheMinutes ?? "15", 10) || 15;

  const [snapshot, setSnapshot] = useState<StorageSnapshot | null>(() => readCachedSnapshot());
  const [isScanning, setIsScanning] = useState<boolean>(true);

  const runFullScan = useCallback(async (showStatusToast: boolean) => {
    setIsScanning(true);
    let toast: Toast | undefined;
    if (showStatusToast) {
      toast = await showToast({ style: Toast.Style.Animated, title: "Scanning storage..." });
    }
    try {
      const fresh = await scanFullStorageSnapshot();
      setSnapshot(fresh);
      if (toast) {
        toast.style = Toast.Style.Success;
        toast.title = "Storage updated";
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to scan storage",
        message,
      });
    } finally {
      setIsScanning(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const fast = await getFastStorageSnapshot();
        if (!cancelled) {
          setSnapshot(fast);
        }

        const cached = readCachedSnapshot();
        if (!cached || !cached.categoriesComplete || isCacheStale(cached, cacheMinutes)) {
          if (!cancelled) {
            setIsScanning(true);
          }
          const full = await scanFullStorageSnapshot();
          if (!cancelled) {
            setSnapshot(full);
            setIsScanning(false);
          }
        } else if (!cancelled) {
          setIsScanning(false);
        }
      } catch (error) {
        if (!cancelled) {
          setIsScanning(false);
          await showToast({
            style: Toast.Style.Failure,
            title: "Could not read storage info",
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [cacheMinutes]);

  const appearance = environment.appearance === "light" ? "light" : "dark";

  const { overviewSvgUri, categorySvgUris } = useMemo(() => {
    const uris = new Map<StorageCategoryId, string>();
    if (!snapshot) {
      return { overviewSvgUri: "", categorySvgUris: uris };
    }
    const overview = buildStorageBarSvgDataUri(snapshot, appearance, unitSystem, isScanning, null);
    for (const category of snapshot.categories) {
      uris.set(category.id, buildStorageBarSvgDataUri(snapshot, appearance, unitSystem, isScanning, category.id));
    }
    return { overviewSvgUri: overview, categorySvgUris: uris };
  }, [snapshot, appearance, unitSystem, isScanning]);

  if (!snapshot) {
    return <List isLoading={true} searchBarPlaceholder="Reading device storage..." />;
  }

  const { volume, platform } = snapshot;
  const usedFraction = volume.totalBytes > 0 ? volume.usedBytes / volume.totalBytes : 0;
  const usedPercentText = formatPercent(volume.usedBytes, volume.totalBytes);
  const showPurgeable = platform === "darwin" && volume.purgeableBytes > 100 * 1000 * 1000;
  const sortedCategories = [...snapshot.categories].sort((a, b) => b.bytes - a.bytes);

  return (
    <List isLoading={isScanning} isShowingDetail searchBarPlaceholder="Filter storage categories...">
      <List.Section title="Drive">
        <List.Item
          id="overview"
          icon={{ source: Icon.HardDrive, tintColor: getUsageColor(usedFraction) }}
          title={volume.name}
          accessories={[{ tag: { value: usedPercentText, color: getUsageColor(usedFraction) } }]}
          detail={
            <List.Item.Detail
              markdown={`![Device Storage](${overviewSvgUri})`}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label
                    title="Used"
                    text={formatBytes(volume.usedBytes, unitSystem, platform)}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Available"
                    text={formatBytes(volume.availableBytes, unitSystem, platform)}
                  />
                  {showPurgeable && (
                    <List.Item.Detail.Metadata.Label
                      title="Purgeable"
                      text={formatBytes(volume.purgeableBytes, unitSystem, platform)}
                    />
                  )}
                  <List.Item.Detail.Metadata.Label
                    title="Total Capacity"
                    text={formatBytes(volume.totalBytes, unitSystem, platform)}
                  />
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Label title="Filesystem" text={volume.filesystem} />
                  <List.Item.Detail.Metadata.Label title="Mount Point" text={volume.mountPoint} />
                  <List.Item.Detail.Metadata.Label
                    title="Last Scanned"
                    text={snapshot.categoriesComplete ? formatRelativeTime(snapshot.scannedAt) : "Scanning..."}
                  />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <Action
                title="Open System Storage Settings"
                icon={Icon.Gear}
                onAction={() => void openSystemStorageSettings()}
              />
              <Action
                title="Refresh Storage Data"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void runFullScan(true)}
              />
              <Action.ShowInFinder
                title="Open Root Drive"
                path={volume.mountPoint}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "f" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "f" },
                }}
              />
              <Action.CopyToClipboard
                title="Copy Storage Summary"
                shortcut={Keyboard.Shortcut.Common.Copy}
                content={buildClipboardSummary(snapshot, unitSystem)}
              />
            </ActionPanel>
          }
        />
      </List.Section>

      <List.Section title="Categories">
        {sortedCategories.map((category) => {
          const sizeLabel = formatBytes(category.bytes, unitSystem, platform);
          const percentLabel = formatPercent(category.bytes, volume.totalBytes);
          const categorySvgUri = categorySvgUris.get(category.id) ?? overviewSvgUri;
          const primaryPath = category.paths[0];
          const displayPaths = category.paths.map(formatDisplayPath).join(", ");

          return (
            <List.Item
              key={category.id}
              id={category.id}
              icon={{ source: Icon.CircleFilled, tintColor: category.raycastColor }}
              title={category.label}
              accessories={[{ tag: { value: sizeLabel, color: category.raycastColor } }]}
              detail={
                <List.Item.Detail
                  markdown={`![${category.label}](${categorySvgUri})`}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.TagList title="Category">
                        <List.Item.Detail.Metadata.TagList.Item text={category.label} color={category.raycastColor} />
                      </List.Item.Detail.Metadata.TagList>
                      <List.Item.Detail.Metadata.Label title="Size" text={sizeLabel} />
                      <List.Item.Detail.Metadata.Label title="Share of Drive" text={percentLabel} />
                      {displayPaths && <List.Item.Detail.Metadata.Label title="Locations" text={displayPaths} />}
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Label
                        title="Drive Usage"
                        text={`${formatBytes(volume.usedBytes, unitSystem, platform)} / ${formatBytes(volume.totalBytes, unitSystem, platform)} (${usedPercentText})`}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Available"
                        text={formatBytes(volume.availableBytes, unitSystem, platform)}
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  {primaryPath && (
                    <Action.ShowInFinder
                      title={platform === "win32" ? "Reveal in File Explorer" : "Reveal in Finder"}
                      path={primaryPath}
                    />
                  )}
                  {primaryPath && <Action.Open title="Open Folder" target={primaryPath} icon={Icon.Folder} />}
                  {category.paths.length > 1 && (
                    <ActionPanel.Submenu title="Open Category Folder" icon={Icon.Folder}>
                      {category.paths.map((folderPath) => (
                        <Action.ShowInFinder key={folderPath} title={formatDisplayPath(folderPath)} path={folderPath} />
                      ))}
                    </ActionPanel.Submenu>
                  )}
                  <Action
                    title="Open System Storage Settings"
                    icon={Icon.Gear}
                    shortcut={Keyboard.Shortcut.Common.Open}
                    onAction={() => void openSystemStorageSettings()}
                  />
                  <Action
                    title="Refresh Storage Data"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => void runFullScan(true)}
                  />
                  <Action.CopyToClipboard
                    title="Copy Category Size"
                    shortcut={Keyboard.Shortcut.Common.Copy}
                    content={`${category.label}: ${sizeLabel} (${percentLabel})`}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
