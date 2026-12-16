import { Color, Icon, Image } from "@raycast/api";
import type { ConnectionType, WifiForm } from "./api";

export function wifiLabel(form: WifiForm): string {
  const [kind, band, second] = form.split("_");
  const name = kind === "wireless" ? "Main" : kind === "guest" ? "Guest" : "IoT";
  const bandText = band === "2g" ? "2.4 GHz" : band === "5g" ? "5 GHz" : "6 GHz";
  return `${name} ${bandText}${second ? ` (${second})` : ""}`;
}

export function isMainWifi(form: WifiForm): boolean {
  return form.startsWith("wireless_");
}

export function connectionLabel(connection: ConnectionType): string {
  switch (connection.kind) {
    case "wired":
      return "Wired";
    case "main":
      return connection.band ? `Wi-Fi ${connection.band}` : "Wi-Fi";
    case "guest":
      return connection.band ? `Guest ${connection.band}` : "Guest Wi-Fi";
    case "iot":
      return connection.band ? `IoT ${connection.band}` : "IoT";
    default:
      return "Unknown";
  }
}

export function connectionIcon(connection: ConnectionType): Image.ImageLike {
  switch (connection.kind) {
    case "wired":
      return { source: Icon.Plug, tintColor: Color.Blue };
    case "guest":
      return { source: Icon.TwoPeople, tintColor: Color.Orange };
    case "iot":
      return { source: Icon.LightBulb, tintColor: Color.Yellow };
    case "main":
      return { source: Icon.Wifi, tintColor: Color.Green };
    default:
      return Icon.QuestionMark;
  }
}

export function formatBytes(bytes: number | undefined): string | undefined {
  if (bytes === undefined || !Number.isFinite(bytes)) return undefined;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export function formatDuration(seconds: number | undefined): string | undefined {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return undefined;
  const s = Math.floor(seconds);
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${s}s`;
}

export function titleCase(text: string | undefined): string | undefined {
  if (!text) return undefined;
  return text.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function onOff(value: boolean | undefined): string {
  return value === undefined ? "Unknown" : value ? "On" : "Off";
}

export function isInternetOnline(status: string | undefined): boolean | undefined {
  if (!status) return undefined;
  const value = status.toLowerCase();
  if (["connected", "online", "true", "1", "on"].includes(value)) return true;
  if (["disconnected", "offline", "unplugged", "false", "0", "off", "connecting"].includes(value)) return false;
  return undefined;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
