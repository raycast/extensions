import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { clearSavedDevices, isAvailableDevice, loadDevices, turnDeviceOff, turnDeviceOn } from "../lib/devices";
import { AvailableDevice, Device, DeviceStatusEnum, DeviceTypeEnum } from "../lib/types";
import { split } from "../lib/utils";

const MAX_ITEMS = 12;

const getStateIcon = (device: Device) => ({
  source: device.type === DeviceTypeEnum.Bulb ? Icon.LightBulb : Icon.Plug,
  tintColor: device.isTurnedOn ? Color.Yellow : Color.SecondaryText,
});

const getStateText = (device: Device): Widget.Text => {
  if (device.availabilityStatus === DeviceStatusEnum.SignInFailed) {
    return { value: "Sign-in failed", color: Color.Orange };
  }
  if (!isAvailableDevice(device)) {
    return "Unavailable";
  }
  return device.isTurnedOn ? { value: "On", color: Color.Green } : "Off";
};

export default function DevicesWidget() {
  const { layout } = getPreferenceValues<Preferences.Widgets.Devices>();
  const {
    data: devices,
    error,
    isLoading,
    revalidate,
    mutate,
  } = useCachedPromise(loadDevices, [], {
    keepPreviousData: true,
    // Widgets can't show a toast on their own, so the card shows the error instead.
    onError: () => {},
  });

  // A card shows at most 12 items; available devices come first so they're kept.
  const visibleDevices = split(devices || [], isAvailableDevice)
    .flat()
    .slice(0, MAX_ITEMS);

  // Kept devices may show outdated states when the latest refresh failed.
  const staleAccessories: Widget.Accessory[] = error
    ? [
        {
          icon: { source: Icon.Warning, tintColor: Color.SecondaryText },
          tooltip: `Couldn't refresh: ${error.message}`,
        },
      ]
    : [];

  // Fetches the device list from the cloud again and rescans the network.
  const refresh = () => {
    clearSavedDevices();
    revalidate();
  };

  const toggleDevice = (device: AvailableDevice) =>
    mutate(device.isTurnedOn ? turnDeviceOff(device) : turnDeviceOn(device), {
      optimisticUpdate: (data) =>
        data?.map((d) => (d.deviceId === device.deviceId ? { ...d, isTurnedOn: !device.isTurnedOn } : d)),
      shouldRevalidateAfter: isLoading,
    }).catch(() => {
      // The failure toast is shown by turnDeviceOn/turnDeviceOff, and the optimistic update is rolled back.
    });

  const refreshAction = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );

  return (
    <Widget.List
      isLoading={isLoading}
      layout={layout}
      actions={
        <ActionPanel>
          <Action
            title="Manage Devices"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "view", type: LaunchType.UserInitiated })}
          />
          {refreshAction}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't load devices" : "No devices found"}
        subtitle={error?.message ?? "Check your devices are plugged in and connected to Wi-Fi"}
      />
      {visibleDevices.map((device) => (
        <Widget.List.Item
          key={device.deviceId}
          id={device.deviceId}
          title={device.alias}
          subtitle={getStateText(device)}
          icon={getStateIcon(device)}
          accessories={staleAccessories}
          actions={
            isAvailableDevice(device) ? (
              <ActionPanel>
                <Action
                  title={device.isTurnedOn ? "Turn off" : "Turn on"}
                  icon={Icon.Power}
                  onAction={() => toggleDevice(device)}
                />
                {refreshAction}
              </ActionPanel>
            ) : device.availabilityStatus === DeviceStatusEnum.SignInFailed ? (
              <ActionPanel>
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            ) : undefined
          }
        />
      ))}
    </Widget.List>
  );
}
