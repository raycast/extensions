import { Color, Icon, Image } from "@raycast/api";
import { getProgressIcon } from "@raycast/utils";
import { AvailabilityLevel, availabilityLevel, StationCounts } from "./station-data";

/** What a network reports. A count that the network does not report is not shown. */
export type NetworkFlags = { hasEbikes: boolean; hasRegularBikes: boolean; hasDocks: boolean };

const LEVEL_COLOR: Record<AvailabilityLevel, Color> = {
  good: Color.Green,
  low: Color.Yellow,
  none: Color.Red,
};

export function countColor(count: number): Color {
  return LEVEL_COLOR[availabilityLevel(count)];
}

/** The part of the docks that has a bike, from 0 to 1. Undefined when the docks are unknown or the station is empty. */
export function occupancy({ total, docks }: StationCounts): number | undefined {
  if (docks === null) return undefined;
  const capacity = total + docks;
  return capacity > 0 ? total / capacity : undefined;
}

/** How full the ring is. Without dock data the ring is full when the station has a bike. */
export function ringFraction(counts: StationCounts): number | undefined {
  return occupancy(counts) ?? (counts.docks === null ? (counts.total > 0 ? 1 : 0) : undefined);
}

/**
 * A ring that fills with the bikes at the station. Without dock data the ring is full when the station has a bike.
 * An offline station has no ring.
 */
export function stationIcon(counts: StationCounts, online: boolean): Image.ImageLike {
  if (!online) return { source: Icon.CircleDisabled, tintColor: Color.SecondaryText };
  return getProgressIcon(ringFraction(counts) ?? 0, countColor(counts.total));
}

/** Has the fields that list items and widget items share. */
export interface CountAccessory {
  icon?: { source: Icon; tintColor: Color };
  text: { value: string; color: Color };
  tooltip: string;
}

/** The number of digits of the longest count in each column of the list. */
export type ColumnDigits = Record<keyof StationCounts, number>;

export function columnDigits(counts: StationCounts[]): ColumnDigits {
  const digits: ColumnDigits = { regular: 1, ebikes: 1, docks: 1, total: 1 };
  for (const count of counts) {
    for (const key of Object.keys(digits) as Array<keyof StationCounts>) {
      const value = count[key];
      if (value !== null) digits[key] = Math.max(digits[key], String(value).length);
    }
  }
  return digits;
}

const SANS_SERIF_ZERO = 0x1d7e2;
const EN_SPACE = "\u2002";
/** Has no width. It is not white space, so a trim cannot remove the spaces before it. */
const WORD_JOINER = "\u2060";

/** Adds space after a text, so the next accessory is clearly a different group. */
export function withGroupGap(text: string): string {
  return text + EN_SPACE.repeat(2) + WORD_JOINER;
}

/**
 * Writes a count with a fixed width, so the columns of the list align. The digits of the Raycast font have
 * different widths. The mathematical sans-serif digits all have the same width, and an en space is as wide as one.
 * The padding is after the count, so the count stays next to its icon.
 */
export function alignCount(count: number, digits: number): string {
  const text = String(count);
  const padding = EN_SPACE.repeat(Math.max(0, digits - text.length));
  return text.replace(/\d/g, (digit) => String.fromCodePoint(SANS_SERIF_ZERO + Number(digit))) + padding + WORD_JOINER;
}

/** With `digits`, the count has a fixed width. Without it, the count is plain text. */
export function countAccessory(icon: Icon, count: number, tooltip: string, digits?: number): CountAccessory {
  const color = countColor(count);
  const value = digits === undefined ? String(count) : alignCount(count, digits);
  return { icon: { source: icon, tintColor: color }, text: { value, color }, tooltip };
}

/** A station without dock data, in a network that reports docks for its other stations. */
function unknownDocksAccessory(digits?: number): CountAccessory {
  const dash = "–";
  const value = digits === undefined ? dash : dash + EN_SPACE.repeat(Math.max(0, digits - 1)) + WORD_JOINER;
  return {
    icon: { source: Icon.ArrowDown, tintColor: Color.SecondaryText },
    text: { value, color: Color.SecondaryText },
    tooltip: "Empty docks unknown",
  };
}

function docksAccessory(docks: number | null, digits?: number): CountAccessory {
  return docks === null
    ? unknownDocksAccessory(digits)
    : countAccessory(Icon.ArrowDown, docks, "Empty docks available", digits);
}

const OFFLINE_ACCESSORY: CountAccessory = {
  text: { value: "Offline", color: Color.Red },
  tooltip: "Station is offline",
};

export function stationAccessories(
  counts: StationCounts,
  online: boolean,
  flags: NetworkFlags,
  columns?: ColumnDigits,
): CountAccessory[] {
  if (!online) return [OFFLINE_ACCESSORY];
  const accessories = [
    ...(flags.hasRegularBikes
      ? [countAccessory(Icon.Bike, counts.regular, "Regular bikes available", columns?.regular)]
      : []),
    ...(flags.hasEbikes ? [countAccessory(Icon.Bolt, counts.ebikes, "Electric bikes available", columns?.ebikes)] : []),
    ...(flags.hasDocks ? [docksAccessory(counts.docks, columns?.docks)] : []),
  ];
  if (!columns) return accessories;
  return accessories.map((accessory, index) =>
    index === accessories.length - 1
      ? accessory
      : { ...accessory, text: { ...accessory.text, value: withGroupGap(accessory.text.value) } },
  );
}

/** One number for narrow rows, such as a list beside its detail panel. */
export function totalAccessory(counts: StationCounts, online: boolean, columns: ColumnDigits): CountAccessory {
  return online ? countAccessory(Icon.Bike, counts.total, "Bikes available", columns.total) : OFFLINE_ACCESSORY;
}

/** "3 regular · 1 electric · 12 docks" */
export function countSummary(counts: StationCounts, flags: NetworkFlags): string {
  return [
    ...(flags.hasRegularBikes ? [`${counts.regular} regular`] : []),
    ...(flags.hasEbikes ? [`${counts.ebikes} electric`] : []),
    ...(flags.hasDocks && counts.docks !== null ? [`${counts.docks} docks`] : []),
  ].join(" · ");
}
