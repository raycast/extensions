import { Action, ActionPanel, Color, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { Device } from "../core/devices/devices.model";
import { getDevicesService } from "../core/devices/devices.service";
import {
  batteryAccessories,
  changeConnection,
  sameWidgetDevices,
  selectWidgetDevices,
} from "../core/devices/widget-devices";

type State = { devices: Device[]; failed: boolean };

const isWindows = process.platform === "win32";
// Windows reads devices through PowerShell, which is slower, so the visible card polls less often there.
const VISIBLE_REFRESH_MS = isWindows ? 60_000 : 15_000;
// Windows connect and disconnect calls can run longer than the ~30 s a widget action may take,
// so on Windows the card leaves them to Manage Bluetooth Connections.
const canChangeConnections = !isWindows;

function loadDevices(): State {
  const { bluetoothBackend, fuzzyRatio, favoriteDevice1, favoriteDevice2, favoriteDevice3 } =
    getPreferenceValues<ExtensionPreferences>();
  try {
    const service = getDevicesService(bluetoothBackend);
    if (!service) return { devices: [], failed: true };
    const devices = selectWidgetDevices(
      service.getDevices(),
      [favoriteDevice1, favoriteDevice2, favoriteDevice3],
      fuzzyRatio ?? "",
    );
    return { devices, failed: false };
  } catch {
    return { devices: [], failed: true };
  }
}

function currentService() {
  return getDevicesService(getPreferenceValues<ExtensionPreferences>().bluetoothBackend);
}

function openManageBluetoothConnections() {
  return launchCommand({ name: "manage-bluetooth-connections", type: LaunchType.UserInitiated });
}

export default function BluetoothDevices() {
  const [state, setState] = useState<State>();
  const refresh = useCallback(() => {
    const next = loadDevices();
    // Keep the old state when nothing on the card changed, so the 15 s poll does not re-render.
    setState((previous) =>
      previous && previous.failed === next.failed && sameWidgetDevices(previous.devices, next.devices)
        ? previous
        : next,
    );
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const openAction = (
    <Action title="Open Manage Bluetooth Connections" icon={Icon.Bluetooth} onAction={openManageBluetoothConnections} />
  );

  return (
    <Widget.List
      isLoading={!state}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {openAction}
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={state?.failed ? "Bluetooth Unavailable" : "No Connected Devices"}
        subtitle={state?.failed ? "Open Manage Bluetooth Connections for details" : "Connected devices appear here"}
      />
      {state?.devices.map((device) => (
        <Widget.List.Item
          key={device.macAddress}
          id={device.macAddress}
          title={device.name || device.macAddress}
          icon={device.icon}
          subtitle={device.connected ? undefined : { value: "Not connected", color: Color.SecondaryText }}
          accessories={batteryAccessories(device)}
          actions={
            <ActionPanel>
              {openAction}
              {canChangeConnections &&
                device.controllable &&
                (device.connected ? (
                  <Action
                    title="Disconnect"
                    icon={{ source: "icons/disconnect.svg", tintColor: Color.PrimaryText }}
                    onAction={() => changeConnection("disconnect", device, currentService, refresh)}
                  />
                ) : (
                  <Action
                    title="Connect"
                    icon={{ source: "icons/connect.svg", tintColor: Color.PrimaryText }}
                    onAction={() => changeConnection("connect", device, currentService, refresh)}
                  />
                ))}
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
