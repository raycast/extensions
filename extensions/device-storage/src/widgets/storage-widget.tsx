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
import { usePromise } from "@raycast/utils";
import { getWidgetStorageSnapshot, openSystemStorageSettings } from "../storage";
import { isCacheStale } from "../storage/cache";
import {
  buildClipboardSummary,
  formatBytes,
  formatCompactBytes,
  formatPercent,
  formatRelativeTime,
  getUsageColor,
} from "../storage/format";
import { UnitSystem } from "../storage/types";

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
  const preferences = getPreferenceValues<Preferences.Widgets.StorageWidget>();
  const unitSystem: UnitSystem = preferences.unitSystem ?? "auto";
  const cacheMinutes = Number.parseInt(preferences.cacheMinutes ?? "15", 10) || 15;
  const variant = preferences.gaugeVariant === "dial" ? Widget.Gauges.Variant.Dial : Widget.Gauges.Variant.Ring;

  const {
    data: snapshot,
    isLoading,
    error,
  } = usePromise(getWidgetStorageSnapshot, [cacheMinutes], {
    onError: () => {},
  });

  const cardActions = (
    <ActionPanel>
      <Action title="Open Device Storage" icon={Icon.HardDrive} onAction={openDeviceStorageCommand} />
      <Action title="Open System Storage Settings" icon={Icon.Gear} onAction={openSystemStorageSettings} />
      <Action title="Configure Widget" icon={Icon.Switch} onAction={openCommandPreferences} />
    </ActionPanel>
  );

  const volume = snapshot?.volume;
  const platform = snapshot?.platform ?? "darwin";
  const usedFraction = volume && volume.totalBytes > 0 ? clampFraction(volume.usedBytes / volume.totalBytes) : 0;
  const usageColor = getUsageColor(usedFraction);
  const categoriesStale = snapshot ? snapshot.categoriesComplete && isCacheStale(snapshot, cacheMinutes) : false;

  const topCategories = snapshot
    ? [...snapshot.categories]
        .filter((c) => c.bytes > 0)
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 7)
    : [];

  return (
    <Widget.Gauges isLoading={isLoading} variant={variant} actions={cardActions}>
      <Widget.EmptyState
        title={error ? "Unable to Read Storage" : "Device Storage"}
        subtitle={error ? error.message || "Try opening Device Storage." : "Reading disk usage..."}
      />
      {snapshot && volume && (
        <>
          <Widget.Gauges.Item
            id="volume"
            title={volume.name}
            subtitle={`${formatCompactBytes(volume.availableBytes, unitSystem, platform)} free`}
            value={`${Math.round(usedFraction * 100)}%`}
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
            const displayValue = category.isPartial && compactSize.length <= 4 ? `~${compactSize}` : compactSize;
            const percentLabel = formatPercent(category.bytes, volume.totalBytes);
            const fraction = clampFraction(volume.totalBytes > 0 ? category.bytes / volume.totalBytes : 0);
            const primaryPath = category.paths[0];

            let tooltip = `${category.label}: ${category.isPartial ? "~" : ""}${sizeLabel} (${percentLabel})`;
            if (category.isPartial) {
              tooltip += " • Partial estimate";
            }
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
                value={displayValue}
                fraction={fraction}
                color={category.raycastColor}
                isStale={categoriesStale || Boolean(category.isPartial)}
                tooltip={tooltip}
                actions={
                  <ActionPanel>
                    {primaryPath && <Action.ShowInFinder title="Reveal in Finder" path={primaryPath} />}
                    <Action title="Open Device Storage" icon={Icon.HardDrive} onAction={openDeviceStorageCommand} />
                    <Action.CopyToClipboard
                      title="Copy Category Size"
                      content={`${category.label}: ${category.isPartial ? "~" : ""}${sizeLabel} (${percentLabel})`}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </>
      )}
    </Widget.Gauges>
  );
}
