import { Color, Icon, type Image } from "@raycast/api";
import {
  formatNumber,
  formatSetpointRanges,
  type AcMode,
  type AcState,
  type FanSpeed,
  type SetpointLimits,
  type ZoneState,
} from "@oscartbeaumont/airtouch";

export function formatTemperature(value: number | null | undefined): string {
  return value === null || value === undefined
    ? "—"
    : `${formatNumber(value)}°C`;
}

export function formatTemperatureShort(
  value: number | null | undefined,
): string {
  return value === null || value === undefined
    ? "—"
    : `${formatNumber(value)}°`;
}

export function formatLabel(value: string): string {
  if (value === "auto_heat") return "Auto (heat)";
  if (value === "auto_cool") return "Auto (cool)";
  if (value === "away_off") return "Away (off)";
  if (value === "away_on") return "Away (on)";
  const words = value.replace(/_/g, " ");
  return words.length > 0
    ? words[0]!.toUpperCase() + words.slice(1)
    : "Unknown";
}

export function formatMode(mode: AcMode): string {
  return formatLabel(mode);
}

export function formatDriverName(driver: string, name: string): string {
  return driver === "airtouch4" || driver === "airtouch5"
    ? `${name} (Experimental)`
    : name;
}

export function formatFanSpeed(fanSpeed: FanSpeed | "unknown"): string {
  return formatLabel(fanSpeed);
}

export function acSubtitle(ac: AcState): string {
  const room =
    ac.temperature === null
      ? ""
      : ` · Room ${formatTemperature(ac.temperature)}`;
  return `${ac.on ? "On" : "Off"} · ${formatMode(ac.mode)} · Fan ${formatFanSpeed(ac.fanSpeed)} · Target ${formatTemperature(ac.setpoint)}${room}`;
}

export function acSummary(ac: AcState): string {
  return `${ac.name}: ${ac.on ? "On" : "Off"} · ${formatMode(ac.mode)} · ${formatTemperature(ac.setpoint)} target · ${formatTemperature(ac.temperature)} room`;
}

export function zoneSubtitle(zone: ZoneState): string {
  const parts = [zone.on ? "On" : "Off", `${zone.damper}% damper`];
  if (zone.spillActive) parts.push("spill active");
  if (zone.supportsTurbo) parts.push("turbo capable");
  return parts.join(" · ");
}

export function acRangeText(ac: AcState): string {
  return formatSetpointRanges(ac.setpointRanges);
}

export function acIcon(ac: AcState): Image.ImageLike {
  if (!ac.on) return { source: Icon.Power, tintColor: Color.SecondaryText };
  switch (ac.mode) {
    case "cool":
    case "auto_cool":
      return { source: Icon.Snowflake, tintColor: Color.Blue };
    case "heat":
    case "auto_heat":
      return { source: Icon.Sun, tintColor: Color.Orange };
    case "dry":
      return { source: Icon.Droplets, tintColor: Color.Blue };
    case "fan":
      return { source: Icon.Wind, tintColor: Color.Purple };
    default:
      return { source: Icon.Temperature, tintColor: Color.Green };
  }
}

export function zoneIcon(zone: ZoneState): Image.ImageLike {
  if (zone.on) return { source: Icon.CheckCircle, tintColor: Color.Green };
  return { source: Icon.Circle, tintColor: Color.SecondaryText };
}

export function modeIcon(mode: AcMode): Image.ImageLike {
  switch (mode) {
    case "cool":
    case "auto_cool":
      return { source: Icon.Snowflake, tintColor: Color.Blue };
    case "heat":
    case "auto_heat":
      return { source: Icon.Sun, tintColor: Color.Orange };
    case "dry":
      return { source: Icon.Droplets, tintColor: Color.Blue };
    case "fan":
      return { source: Icon.Wind, tintColor: Color.Purple };
    default:
      return { source: Icon.Temperature, tintColor: Color.Green };
  }
}

export function modeDescription(mode: AcMode): string {
  switch (mode) {
    case "auto":
      return "Maintain the target temperature automatically";
    case "heat":
      return "Warm the house";
    case "cool":
      return "Cool the house";
    case "dry":
      return "Reduce humidity";
    case "fan":
      return "Circulate air without heating or cooling";
    default:
      return "";
  }
}

export function clampTemperature(value: number, range: SetpointLimits): number {
  const rounded = Math.round(value * 10) / 10;
  return Math.min(range.max, Math.max(range.min, rounded));
}
