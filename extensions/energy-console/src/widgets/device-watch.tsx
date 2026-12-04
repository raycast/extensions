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
import { useCallback, useEffect } from "react";
import { batteryScope } from "../devices/battery-cache";
import { createEcoFlowService } from "../devices/runtime";
import { clearWatchedSerial, readWatchedSerial } from "../devices/watch-selection";
import { useAsyncValue } from "../hooks/useAsyncValue";
import { formatBatteryLevel, formatWatts } from "../utils/formatters";

export default function DeviceWatch() {
  const prefs = getPreferenceValues<Preferences>();
  const scope = prefs.accessKey && prefs.secretKey ? batteryScope(prefs) : "";
  const serial = prefs.watchedDeviceSerial?.trim() ?? "";
  return <Watch key={scope + "/" + serial} scope={scope} serial={serial} readings={prefs.watchReadings} />;
}

function Watch({ scope, serial, readings }: { scope: string; serial: string; readings: string | undefined }) {
  const { watchShowChargeRing } = getPreferenceValues<Preferences>();
  const load = useCallback(async () => {
    if (!scope) return;
    const selected = serial || (await readWatchedSerial(scope));
    if (!selected) return;
    return createEcoFlowService(AbortSignal.timeout(22_000)).getDeviceSnapshot(selected, "serial");
  }, [scope, serial]);
  const { data, error, isLoading, revalidate } = useAsyncValue(load);
  useEffect(() => {
    const timer = setInterval(() => {
      void revalidate();
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const device = error ? undefined : data;
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {device && (
            <Action
              title="Open Watched Device"
              icon={Icon.Battery}
              onAction={() =>
                launchCommand({
                  name: "device-detail",
                  type: LaunchType.UserInitiated,
                  arguments: { device: device.serialNumber },
                })
              }
            />
          )}
          {scope && !serial && (
            <Action
              title="Choose Watched Device"
              icon={Icon.Eye}
              onAction={() => launchCommand({ name: "choose-watched-device", type: LaunchType.UserInitiated })}
            />
          )}
          {!serial && (device || error) && (
            <Action
              title="Clear Watched Device"
              icon={Icon.XMarkCircle}
              onAction={async () => {
                await clearWatchedSerial(scope);
                await revalidate();
              }}
            />
          )}
          <Action title="Widget Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <Action title="Refresh Device" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          !scope
            ? "Set up Energy Console"
            : error
              ? "Watched device unavailable"
              : !device
                ? "Choose a device to watch"
                : !device.online
                  ? device.name + " is offline"
                  : "No selected readings"
        }
        subtitle={error ? "Check the connection and selected serial" : (device?.name ?? "Open the widget actions")}
      />
      {device?.online && readings !== "power" && device.batteryLevel !== undefined && (
        <Widget.Stats.Item
          title="Battery"
          value={formatBatteryLevel(device.batteryLevel)}
          {...(watchShowChargeRing === false
            ? {}
            : {
                fraction: device.batteryLevel / 100,
                color: device.batteryLevel <= 20 ? Color.Orange : Color.Green,
              })}
          tooltip={device.name}
        />
      )}
      {device?.online && readings !== "charge" && device.inputWatts !== undefined && (
        <Widget.Stats.Item title="Input" value={formatWatts(device.inputWatts)} tooltip={device.name} />
      )}
      {device?.online && readings !== "charge" && device.outputWatts !== undefined && (
        <Widget.Stats.Item title="Output" value={formatWatts(device.outputWatts)} tooltip={device.name} />
      )}
    </Widget.Stats>
  );
}
