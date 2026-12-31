import { Color, Toast, Widget, showToast } from "@raycast/api";
import { DevicesMap } from "./constants/specifications";
import { Device } from "./devices.model";
import { DevicesService } from "./devices.service";
import { DeviceBatteryLevels } from "./devices.types";
import { findDevice } from "./find-device";

const MAX_WIDGET_DEVICES = 12;
const LOW_BATTERY_PERCENT = 20;

// Same order and icons as the accessories in Manage Bluetooth Connections.
const batteryParts: { key: keyof DeviceBatteryLevels; label: string }[] = [
  { key: "main", label: "Battery" },
  { key: "case", label: "Case" },
  { key: "left", label: "Left" },
  { key: "right", label: "Right" },
];

/**
 * Connected devices first, then the favorite devices (from preferences) that are not connected,
 * so the card can offer to connect them. Each device appears once, at most 12 in total.
 */
export function selectWidgetDevices(
  devices: Device[],
  favoriteNames: (string | undefined)[],
  fuzzyRatio: string,
): Device[] {
  const seen = new Set<string>();
  const selected: Device[] = [];
  const add = (device: Device) => {
    const key = device.macAddress.toUpperCase();
    if (seen.has(key)) return;
    seen.add(key);
    selected.push(device);
  };

  devices.filter((device) => device.connected).forEach(add);

  for (const name of favoriteNames) {
    const nameOrMacAddress = name?.trim();
    if (!nameOrMacAddress) continue;
    try {
      const favorite = findDevice(devices, nameOrMacAddress, fuzzyRatio);
      if (favorite) add(favorite);
    } catch {
      // An invalid fuzzy ratio fails the favorite commands too; the card then shows connected devices only.
    }
  }

  return selected.slice(0, MAX_WIDGET_DEVICES);
}

/** Battery levels as widget accessories. Like the command, only connected devices show them. */
export function batteryAccessories(device: Device): Widget.Accessory[] {
  if (!device.connected) return [];

  const specification =
    device.vendorId && device.productId ? DevicesMap[device.vendorId]?.[device.productId] : undefined;

  return batteryParts.flatMap(({ key, label }) => {
    const level = device.batteryLevels[key];
    if (!level) return [];

    const percent = Number.parseInt(level, 10);
    const isLow = Number.isFinite(percent) && percent <= LOW_BATTERY_PERCENT;
    const iconPath = (key !== "main" && specification?.[key]) || "icons/bolt.svg";

    return [
      {
        text: isLow ? { value: level, color: Color.Red } : level,
        icon: { source: iconPath, tintColor: Color.PrimaryText },
        tooltip: `${label}: ${level}`,
      },
    ];
  });
}

const batteryKeys = batteryParts.map(({ key }) => key);

/** Whether two device lists would render the same card, so an unchanged refresh can keep the old state. */
export function sameWidgetDevices(a: Device[], b: Device[]): boolean {
  return (
    a.length === b.length &&
    a.every((device, index) => {
      const other = b[index];
      return (
        device.macAddress === other.macAddress &&
        device.name === other.name &&
        device.connected === other.connected &&
        device.controllable === other.controllable &&
        String(device.icon.source) === String(other.icon.source) &&
        batteryKeys.every((key) => device.batteryLevels[key] === other.batteryLevels[key])
      );
    })
  );
}

/**
 * Connects or disconnects one device from a widget action. Feedback is a toast, so Raycast stays open
 * and the card shows the new state; failures show a fixed title, never the raw error.
 */
export async function changeConnection(
  action: "connect" | "disconnect",
  device: Device,
  getService: () => Pick<DevicesService, "connectDevice" | "disconnectDevice"> | undefined,
  onDone: () => void,
): Promise<boolean> {
  const connect = action === "connect";
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: connect ? "Connecting..." : "Disconnecting...",
    message: device.name || device.macAddress,
  });
  let succeeded = false;
  try {
    const service = getService();
    succeeded =
      !!service && (connect ? service.connectDevice(device.macAddress) : service.disconnectDevice(device.macAddress));
  } catch {
    succeeded = false;
  } finally {
    toast.style = succeeded ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = succeeded
      ? connect
        ? "Connected"
        : "Disconnected"
      : connect
        ? "Failed to Connect"
        : "Failed to Disconnect";
    onDone();
  }
  return succeeded;
}
