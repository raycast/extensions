import { ResivoDevice, ResivoOperatingMode } from "../types/ResivoDevice";

export const getDoorMode = (device: ResivoDevice): ResivoOperatingMode =>
  device.deviceConfiguration?.operatingMode?.mode ?? "regular";

export const getDoorModeTitle = (mode: ResivoOperatingMode) => {
  switch (mode) {
    case "regular":
      return "Normal";
    case "permanentlyUnlocked":
      return "Permanent Open";
    case "permanentlyLocked":
      return "Locked";
    case "office":
      return "Office Mode";
    case "dayNight":
      return "Day/Night Mode";
  }
};
