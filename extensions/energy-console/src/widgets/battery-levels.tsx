import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { useCallback, useRef } from "react";
import { EcoFlowApiError } from "../api/client";
import { batteryScope, forgetBatteryCache, readBatteryCache, saveBatteryCache } from "../devices/battery-cache";
import { batteryOverview } from "../devices/battery-overview";
import { createEcoFlowService } from "../devices/runtime";
import { useAsyncValue } from "../hooks/useAsyncValue";
import { formatBatteryLevel, formatWatts } from "../utils/formatters";

export default function BatteryLevels() {
  const prefs = getPreferenceValues<Preferences>();
  const scope = prefs.accessKey?.trim() && prefs.secretKey?.trim() ? batteryScope(prefs) : "";
  return <BatteryCard key={scope} scope={scope} />;
}

function BatteryCard({ scope }: { scope: string }) {
  const force = useRef(false);
  const load = useCallback(async () => {
    if (!scope) return;
    const cached = readBatteryCache(scope);
    const refresh = force.current;
    force.current = false;
    if (!refresh && cached && Date.now() - cached.checkedAt < 5 * 60_000) return { overview: cached, stale: false };
    try {
      const devices = await createEcoFlowService(AbortSignal.timeout(22_000)).listDeviceSnapshots();
      const overview = batteryOverview(devices);
      saveBatteryCache(scope, overview);
      return { overview, stale: false };
    } catch (error) {
      if (error instanceof EcoFlowApiError && (error.code || error.status === 401 || error.status === 403)) {
        forgetBatteryCache(scope);
        throw error;
      }
      if (cached?.gauges.length) return { overview: cached, stale: true };
      throw error;
    }
  }, [scope]);
  const { data, error, isLoading, revalidate } = useAsyncValue(load);
  const overview = error ? undefined : data?.overview;
  const first = overview?.gauges[0];
  const empty = !scope
    ? "Set up Energy Console"
    : error
      ? "Could not read devices"
      : !overview?.total
        ? "No devices found"
        : !overview.online
          ? "All devices offline"
          : overview.failed
            ? "Device readings unavailable"
            : "No battery levels reported";
  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {first && (
            <Action
              title="Open Lowest Reported Battery"
              icon={Icon.Battery}
              onAction={() =>
                launchCommand({
                  name: "device-detail",
                  type: LaunchType.UserInitiated,
                  arguments: { device: first.serial },
                })
              }
            />
          )}
          {!scope && <Action title="Configure Credentials" icon={Icon.Gear} onAction={openExtensionPreferences} />}
          <Action
            title="View Devices"
            icon={Icon.AppWindow}
            onAction={() => launchCommand({ name: "list-devices", type: LaunchType.UserInitiated })}
          />
          {scope && (
            <Action
              title="Refresh Batteries"
              icon={Icon.ArrowClockwise}
              onAction={() => {
                force.current = true;
                return revalidate();
              }}
            />
          )}
          {scope && <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={empty}
        subtitle={
          !scope
            ? "Add both developer keys in preferences"
            : error
              ? "Check your connection and credentials"
              : "View Devices for details"
        }
      />
      {overview?.gauges.map((gauge) => {
        const detail = [
          gauge.input === undefined ? "" : `${formatWatts(gauge.input)} in`,
          gauge.output === undefined ? "" : `${formatWatts(gauge.output)} out`,
        ]
          .filter(Boolean)
          .join(" · ");
        const stamp = new Date(overview.checkedAt).toLocaleString();
        const tooltip = [
          detail,
          data?.stale ? `Last successful check ${stamp}` : `Checked ${stamp}`,
          overview.failed ? `${overview.failed} device readings unavailable` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <Widget.Gauges.Item
            key={gauge.serial}
            title={gauge.name}
            subtitle={detail}
            fraction={gauge.level / 100}
            value={formatBatteryLevel(gauge.level)}
            color={gauge.level <= 20 ? Color.Orange : Color.Green}
            isStale={Boolean(data?.stale)}
            tooltip={tooltip}
          />
        );
      })}
    </Widget.Gauges>
  );
}
