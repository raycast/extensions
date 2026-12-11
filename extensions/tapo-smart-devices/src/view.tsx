import { ActionPanel, List, Action, Icon, showToast, Toast, Keyboard, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { AvailableDevice, Device, DeviceStatusEnum } from "./lib/types";
import {
  clearSavedDevices,
  getDeviceIcon,
  getOnStateText,
  isAvailableDevice,
  loadDevices,
  turnDeviceOn,
  turnDeviceOff,
} from "./lib/devices";
import { split } from "./lib/utils";

const fetchDevices = async () => {
  try {
    return await loadDevices();
  } catch (error) {
    showToast({ title: (error as Error).toString(), style: Toast.Style.Failure });
    throw error;
  }
};

export default function Command() {
  const {
    data: devices,
    isLoading,
    revalidate,
    mutate,
  } = useCachedPromise(fetchDevices, [], { keepPreviousData: true });

  const [availableDevices, unavailableDevices] = split(devices || [], isAvailableDevice);

  // Fetches the device list from the cloud again and rescans the network.
  const refresh = () => {
    clearSavedDevices();
    revalidate();
  };

  const toggleDevice = (device: AvailableDevice) =>
    mutate(device.isTurnedOn ? turnDeviceOff(device) : turnDeviceOn(device), {
      optimisticUpdate: (data) =>
        data?.map((d) => (d.deviceId === device.deviceId ? { ...d, isTurnedOn: !device.isTurnedOn } : d)),
      // Supersede an in-flight refresh, whose result may predate this toggle.
      shouldRevalidateAfter: isLoading,
    }).catch(() => {
      // The failure toast is shown by turnDeviceOn/turnDeviceOff, and the optimistic update is rolled back.
    });

  return (
    <List isLoading={isLoading}>
      <List.Section title="Available">
        {availableDevices.map((device) => (
          <AvailableDeviceListItem device={device} key={device.deviceId} revalidate={refresh} onToggle={toggleDevice} />
        ))}
      </List.Section>
      <List.Section title="Unavailable">
        {unavailableDevices.map((device) => (
          <UnavailableDeviceListItem device={device} key={device.deviceId} revalidate={refresh} />
        ))}
      </List.Section>
      <List.EmptyView
        title="No devices found"
        description="Check your devices if they are plugged and connected to Wi-Fi"
        actions={
          <ActionPanel>
            <Action title="Refresh" onAction={refresh} />
          </ActionPanel>
        }
      />
    </List>
  );
}

type AvailableDeviceProps = {
  device: AvailableDevice;
  revalidate: () => void;
  onToggle: (device: AvailableDevice) => void;
};

const AvailableDeviceListItem = (props: AvailableDeviceProps) => {
  const { device, revalidate, onToggle } = props;

  return (
    <List.Item
      title={device.alias}
      subtitle={device.name}
      key={device.deviceId}
      icon={getDeviceIcon(device)}
      accessories={[{ text: getOnStateText(device) || "" }]}
      actions={
        <ActionPanel>
          <Action title={device.isTurnedOn ? "Turn off" : "Turn on"} onAction={() => onToggle(device)} />
          <Action title="Refresh" shortcut={Keyboard.Shortcut.Common.Refresh} onAction={revalidate} />
        </ActionPanel>
      }
    />
  );
};

const UnavailableDeviceListItem = (props: { device: Device; revalidate: () => void }) => {
  const { device, revalidate } = props;
  const signInFailed = device.availabilityStatus === DeviceStatusEnum.SignInFailed;

  return (
    <List.Item
      title={device.alias}
      subtitle={device.name}
      key={device.deviceId}
      icon={getDeviceIcon(device)}
      accessories={
        signInFailed
          ? [{ icon: Icon.Warning, text: "Sign-in failed", tooltip: "Check your Tapo email and password" }]
          : undefined
      }
      actions={
        <ActionPanel>
          {signInFailed && <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />}
          <Action title="Refresh" onAction={revalidate} />
        </ActionPanel>
      }
    />
  );
};
