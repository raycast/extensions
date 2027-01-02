export type ResivoOperatingMode = "regular" | "permanentlyUnlocked" | "permanentlyLocked" | "office" | "dayNight";

export type ResivoDeviceConfiguration = {
  operatingMode?: { mode: ResivoOperatingMode; timeProfileId?: string | null };
  [key: string]: unknown;
};

export type ResivoDevice = {
  id: string;
  displayName: string;
  deviceType: string;
  siteId: string;
  level: "infrastructure" | "apartment";
  isComponent: boolean;
  isConnectedDevice: boolean;
  connectedDeviceData?: { availability: "online" | "offline" | string };
  deviceStatus: { status: string; batteryLevel?: number };
  deviceConfiguration: ResivoDeviceConfiguration | null;
};
