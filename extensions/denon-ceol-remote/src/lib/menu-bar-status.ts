import { DenonStatus } from "./format";

export interface MenuBarStatusPresentation {
  title: string | undefined;
  iconTintColor: string;
  tooltip: string;
  powerLabel: string;
  volumeLabel: string;
  muteLabel: string;
}

const ACTIVE_ICON_TINT = "raycast-primary-text";
const STANDBY_ICON_TINT = "raycast-secondary-text";
const ERROR_ICON_TINT = "raycast-red";

function formatPowerLabel(status: DenonStatus | null): string {
  if (status?.power === "on") {
    return "On";
  }

  if (status?.power === "standby") {
    return "Standby";
  }

  return "Unknown";
}

function formatVolumeLabel(status: DenonStatus | null): string {
  return status?.volume === null || status?.volume === undefined
    ? "Unknown"
    : String(status.volume);
}

function formatMuteLabel(status: DenonStatus | null): string {
  if (status?.muted === true) {
    return "On";
  }

  if (status?.muted === false) {
    return "Off";
  }

  return "Unknown";
}

function formatTooltip(
  status: DenonStatus | null,
  error: string | null,
): string {
  if (error) {
    return `Denon CEOL: ${error}`;
  }

  if (status?.power === "standby") {
    return "Denon CEOL: standby";
  }

  if (status?.power === "on" && status.volume !== null) {
    const muteSuffix = status.muted ? ", muted" : "";
    return `Denon CEOL: volume ${status.volume}${muteSuffix}`;
  }

  return "Denon CEOL: status unknown";
}

export function getMenuBarStatusPresentation(
  status: DenonStatus | null,
  error: string | null = null,
): MenuBarStatusPresentation {
  return {
    title:
      !error && status?.power === "on" && status.volume !== null
        ? String(status.volume)
        : undefined,
    iconTintColor: error
      ? ERROR_ICON_TINT
      : status?.power === "standby"
        ? STANDBY_ICON_TINT
        : ACTIVE_ICON_TINT,
    tooltip: formatTooltip(status, error),
    powerLabel: formatPowerLabel(status),
    volumeLabel: formatVolumeLabel(status),
    muteLabel: formatMuteLabel(status),
  };
}
