import type { Direction, Parcel } from "../api/parcels";
import { formatNumber, formatShortDate, parseApiDate } from "./format";
import { pointKind } from "./point";

// Nothing left to wait for: deleted, not found and refused
const CLOSED_CODES = ["2", "3", "102", "103"];

function dayKey(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isExpectedToday(parcel: Parcel, now = new Date()): boolean {
  const expected = parcel.expected ? parseApiDate(parcel.expected) : undefined;
  // API dates are Kyiv wall-clock time
  return !!expected && dayKey(expected) === now.toLocaleDateString("en-CA", { timeZone: "Europe/Kyiv" });
}

// What the user has to act on comes first
function rank(parcel: Parcel, now: Date): number {
  if (parcel.stage === "waiting") return parcel.direction === "incoming" ? 0 : 3;
  if (parcel.stage === "transit") return isExpectedToday(parcel, now) ? 1 : 2;
  return parcel.stage === "other" ? 4 : 5;
}

function dueTime(parcel: Parcel): number {
  const value = parcel.stage === "waiting" ? parcel.autoReturn : parcel.expected;
  return (value && parseApiDate(value)?.getTime()) || Number.MAX_SAFE_INTEGER;
}

export function activeParcels(parcels: Parcel[], direction: "all" | Direction, now = new Date()): Parcel[] {
  return parcels
    .filter((parcel) => parcel.stage !== "received" && !CLOSED_CODES.includes(parcel.statusCode))
    .filter((parcel) => direction === "all" || parcel.direction === direction)
    .sort((a, b) => rank(a, now) - rank(b, now) || dueTime(a) - dueTime(b));
}

export function parcelTitle(parcel: Parcel, hideNames: boolean): string {
  if (hideNames) return `Parcel •• ${parcel.number.slice(-4)}`;
  return parcel.description ?? formatNumber(parcel.number);
}

export function pointLabel(parcel: Parcel): string {
  const kind = pointKind(parcel);
  const name = kind === "address" ? "Courier" : kind === "postomat" ? "Locker" : "Branch";
  const number = kind !== "address" && parcel.warehouseNumber ? ` №${parcel.warehouseNumber}` : "";
  return `${parcel.direction === "outgoing" ? "→ " : ""}${name}${number}`;
}

export function dueLabel(parcel: Parcel, now = new Date()): { text: string; tooltip: string } | undefined {
  if (parcel.stage === "waiting") {
    if (!parcel.autoReturn) return undefined;
    const date = formatShortDate(parcel.autoReturn);
    return { text: `until ${date}`, tooltip: `Returns to sender ${date}` };
  }
  if (!parcel.expected) return undefined;
  const date = formatShortDate(parcel.expected);
  return { text: isExpectedToday(parcel, now) ? "Today" : date, tooltip: `Expected ${date}` };
}
