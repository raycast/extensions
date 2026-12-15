import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  openCommandPreferences,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { getFastStorageSnapshot, openSystemStorageSettings } from "../storage";
import { isCacheStale } from "../storage/cache";
import {
  buildClipboardSummary,
  formatBytes,
  formatCompactBytes,
  formatPercent,
  formatRelativeTime,
  getUsageColor,
} from "../storage/format";
import { StorageSnapshot, UnitSystem } from "../storage/types";

interface WidgetPreferences {
  unitSystem?: UnitSystem;
  cacheMinutes?: string;
  gaugeVariant?: "ring" | "dial";
}

function clampFraction(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function openDeviceStorageCommand(): Promise<void> {
  return launchCommand({ name: "show-device-storage", type: LaunchType.UserInitiated });
}

export default function StorageWidget() {
  const preferences = getPreferenceValues<WidgetPreferences>();
  const unitSystem: UnitSystem = preferences.unitSystem ?? "auto";
  const cacheMinutes = Number.parseInt(preferences.cacheMinutes ?? "15", 10) || 15;
  const variant = preferences.gaugeVariant === "dial" ? Widget.Gauges.Variant.Dial : Widget.Gauges.Variant.Ring;

  const [snapshot, setSnapshot] = useState<StorageSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const fast = await getFastStorageSnapshot();
        if (!cancelled) {
          setSnapshot(fast);
          setIsLoading(false);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(error instanceof Error ? error.message : String(error));
          setIsLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const cardActions = (
    <ActionPanel>
      <Action title="Open Device Storage" icon={Icon.HardDrive} onAction={openDeviceStorageCommand} />
      <Action title="Open System Storage Settings" icon={Icon.Gear} onAction={openSystemStorageSettings} />
      <Action title="Configure Widget" icon={Icon.Switch} onAction={openCommandPreferences} />
    </ActionPanel>
  );

  if (isLoading && !snapshot) {
    return <Widget.Gauges isLoading={true} variant={variant} actions={cardActions} />;
  }

  if (!snapshot) {
    return (
      <Widget.Gauges isLoading={false} variant={variant} actions={cardActions}>
        <Widget.EmptyState title="Unable to Read Storage" subtitle={errorMessage ?? "Try opening Device Storage."} />
      </Widget.Gauges>
    );
  }

  const { volume, categories, platform } = snapshot;
  const usedFraction = clampFraction(volume.totalBytes > 0 ? volume.usedBytes / volume.totalBytes : 0);
  const usageColor = getUsageColor(usedFraction);
  const categoriesStale = snapshot.categoriesComplete && isCacheStale(snapshot, cacheMinutes);

  const topCategories = [...categories]
    .filter((c) => c.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 7);

  const freeCompact = formatCompactBytes(volume.availableBytes, unitSystem, platform);
  const usedPercent = `${Math.round(usedFraction * 100)}%`;

  return (
    <Widget.Gauges isLoading={isLoading} variant={variant} actions={cardActions}>
      <Widget.Gauges.Item
        id="volume"
        title={volume.name}
        subtitle={`${freeCompact} free`}
        value={usedPercent}
        fraction={usedFraction}
        icon={{ source: Icon.HardDrive, tintColor: usageColor }}
        color={usageColor}
        tooltip={`${volume.name}: ${formatBytes(volume.usedBytes, unitSystem, platform)} of ${formatBytes(volume.totalBytes, unitSystem, platform)} used (${formatBytes(volume.availableBytes, unitSystem, platform)} available)`}
        actions={
          <ActionPanel>
            <Action title="Open Device Storage" icon={Icon.HardDrive} onAction={openDeviceStorageCommand} />
            <Action title="Open System Storage Settings" icon={Icon.Gear} onAction={openSystemStorageSettings} />
            <Action.CopyToClipboard
              title="Copy Storage Summary"
              content={buildClipboardSummary(snapshot, unitSystem)}
            />
          </ActionPanel>
        }
      />
      {topCategories.map((category) => {
        const sizeLabel = formatBytes(category.bytes, unitSystem, platform);
        const compactSize = formatCompactBytes(category.bytes, unitSystem, platform);
        const percentLabel = formatPercent(category.bytes, volume.totalBytes);
        const fraction = clampFraction(volume.totalBytes > 0 ? category.bytes / volume.totalBytes : 0);
        const primaryPath = category.paths[0];

        let tooltip = `${category.label}: ${sizeLabel} (${percentLabel})`;
        if (!snapshot.categoriesComplete) {
          tooltip += " • Open Device Storage to scan categories";
        } else if (categoriesStale) {
          tooltip += ` • Updated ${formatRelativeTime(snapshot.scannedAt)}`;
        }

        return (
          <Widget.Gauges.Item
            key={category.id}
            id={category.id}
            title={category.label}
            subtitle={percentLabel}
            value={compactSize}
            fraction={fraction}
            color={category.raycastColor}
            isStale={categoriesStale}
            tooltip={tooltip}
            actions={
              <ActionPanel>
                {primaryPath && (
                  <Action.ShowInFinder
                    title={platform === "win32" ? "Reveal in File Explorer" : "Reveal in Finder"}
                    path={primaryPath}
                  />
                )}
                <Action title="Open Device Storage" icon={Icon.HardDrive} onAction={openDeviceStorageCommand} />
                <Action.CopyToClipboard
                  title="Copy Category Size"
                  content={`${category.label}: ${sizeLabel} (${percentLabel})`}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Gauges>
  );
}
