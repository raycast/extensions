import { Color, Widget } from "@raycast/api";
import { DevicesMap } from "./constants/specifications";
import { Device } from "./devices.model";
import { DeviceBatteryLevels } from "./devices.types";
import { findDevice } from "./find-device";

export const MAX_WIDGET_DEVICES = 12;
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
