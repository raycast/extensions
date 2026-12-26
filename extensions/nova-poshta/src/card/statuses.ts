import type { IconName } from "./icons";

export type Tone = "green" | "blue" | "orange" | "red" | "gray";

export interface Badge {
  label: string;
  tone: Tone;
  icon?: IconName;
}

const badge = (label: string, tone: Tone, icon?: IconName): Badge => ({ label, tone, icon });

// Nova Poshta tracking status codes
export function statusBadge(code: string, isPostomat: boolean, fallback: string): Badge {
  const inTransit = badge("In Transit", "blue", "courier");
  const ready = badge(isPostomat ? "At Parcel Locker" : "At Branch", "orange", "pickup");
  const received = badge("Received", "green", "check");
  const refused = badge("Refused", "red", "refused");

  const badges: Record<string, Badge> = {
    "1": badge("Awaiting Shipment", "gray", "clock"),
    "2": badge("Deleted", "gray", "cross"),
    "3": badge("Not Found", "gray", "cross"),
    "4": inTransit,
    "41": inTransit,
    "5": inTransit,
    "6": inTransit,
    "12": badge("Being Packed", "blue"),
    "7": ready,
    "8": ready,
    "9": received,
    "10": received,
    "11": received,
    "106": received,
    "101": badge("Out for Delivery", "blue", "courier"),
    "102": refused,
    "103": refused,
    "104": badge("Address Changed", "orange", "redirect"),
    "105": badge("Storage Ended", "red", "warning"),
    "111": badge("Delivery Failed", "red", "warning"),
    "112": badge("Delivery Postponed", "orange", "calendar"),
  };

  return badges[code] ?? badge(fallback, "gray");
}
