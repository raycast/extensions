import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { useCallback, useEffect, useRef } from "react";
import { EcoFlowApiError } from "../api/client";
import { batteryScope, forgetBatteryCache, readBatteryCache, saveBatteryCache } from "../devices/battery-cache";
import { batteryOverview, compactDeviceName } from "../devices/battery-overview";
import { createEcoFlowService } from "../devices/runtime";
import { useAsyncValue } from "../hooks/useAsyncValue";
import { openEnergyCommand } from "../utils/open-command";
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
      return saveBatteryCache(scope, overview);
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
  useEffect(() => {
    if (!scope) return;
    const timer = setInterval(() => {
      force.current = true;
      void revalidate();
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [scope, revalidate]);
  const overview = error ? undefined : data?.overview;
  const { batteryDisplay, batteryDeviceFilter, batteryShowPower } = getPreferenceValues<Preferences>();
  const filter = batteryDeviceFilter?.trim().toLowerCase() ?? "";
  const gauges = (overview?.gauges ?? [])
    .filter(
      (gauge) => !filter || gauge.name.toLowerCase().includes(filter) || gauge.serial.toLowerCase().includes(filter),
    )
    .slice(0, 12);
  const first = gauges[0];
  const empty = !scope
    ? "Set up Energy Console"
    : error
      ? "Could not read devices"
      : !overview?.total
        ? "No devices found"
        : !overview.online
          ? "All devices offline"
          : filter && overview.gauges.length && !first
            ? "No matching battery readings"
            : overview.failed
              ? "Device readings unavailable"
              : "No battery levels reported";
  const actions = (
    <ActionPanel>
      {first && (
        <Action
          title={filter ? "Open Matching Battery" : "Open Lowest Reported Battery"}
          icon={Icon.Battery}
          onAction={() => openEnergyCommand("device-detail", "Device Detail", first.serial)}
        />
      )}
      {!scope && <Action title="Configure Credentials" icon={Icon.Gear} onAction={openExtensionPreferences} />}
      <Action
        title="View Devices"
        icon={Icon.AppWindow}
        onAction={() => openEnergyCommand("list-devices", "View Devices")}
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
      {scope && <Action title="Widget Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />}
    </ActionPanel>
  );
  const placeholder = (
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
  );
  const items = gauges.map((gauge) => {
    const detail =
      batteryShowPower === false
        ? ""
        : [
            gauge.input === undefined ? "" : `${formatWatts(gauge.input)} in`,
            gauge.output === undefined ? "" : `${formatWatts(gauge.output)} out`,
          ]
            .filter(Boolean)
            .join(" · ");
    const stamp = new Date(overview!.checkedAt).toLocaleString();
    const tooltip = [
      gauge.name,
      detail,
      data?.stale ? `Last successful check ${stamp}` : `Checked ${stamp}`,
      overview?.failed ? `${overview.failed} device readings unavailable` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const common = {
      title: compactDeviceName(gauge.name),
      value: formatBatteryLevel(gauge.level),
      tooltip,
      isStale: Boolean(data?.stale),
    };
    return batteryDisplay === "numbers" ? (
      <Widget.Stats.Item key={gauge.serial} {...common} />
    ) : (
      <Widget.Gauges.Item
        key={gauge.serial}
        {...common}
        subtitle={detail}
        fraction={gauge.level / 100}
        color={gauge.level <= 20 ? Color.Orange : Color.Green}
      />
    );
  });
  return batteryDisplay === "numbers" ? (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {placeholder}
      {items}
    </Widget.Stats>
  ) : (
    <Widget.Gauges variant={batteryDisplay === "dial" ? "dial" : "ring"} isLoading={isLoading} actions={actions}>
      {placeholder}
      {items}
    </Widget.Gauges>
  );
}
