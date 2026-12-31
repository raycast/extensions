// Tells the user once when a Bluetooth device's battery runs low, and again only when it gets very low. Pure.
import type { Level } from "../charts/theme";
import { batteryLevel } from "../charts/bluetooth";
import { type Bluetooth, batteryRows } from "../parsers/bluetooth";
import type { Alert } from "./watch";

/** What each battery was last told about, by its label, such as "AirPods Pro, left". */
export type BluetoothWatch = Record<string, Exclude<Level, "normal">>;

/** Back to normal only above this, or while charging, so a battery near 20% does not tell twice. */
const RESET_PERCENT = 25;

export function watchBluetooth(before: BluetoothWatch, b: Bluetooth): { state: BluetoothWatch; alerts: Alert[] } {
  const state: BluetoothWatch = {};
  const alerts: Alert[] = [];
  const rows = batteryRows(b);
  for (const { label, part } of rows) {
    const level = batteryLevel(part);
    const told = before[label];
    if (level === "normal") {
      // Not yet recovered: keep what was said.
      if (told && !part.charging && part.percent <= RESET_PERCENT) state[label] = told;
      continue;
    }
    state[label] = told === "critical" ? told : level;
    if (told === level || told === "critical") continue;
    alerts.push({
      topic: "bluetooth",
      level,
      title: `${label} at ${Math.round(part.percent)}%`,
      detail: level === "critical" ? "Charge it now, it may turn off soon." : "Charge it soon.",
    });
  }
  // A device that is away keeps what was said, so reconnecting at the same level stays quiet.
  for (const [label, told] of Object.entries(before)) if (!rows.some((r) => r.label === label)) state[label] = told;
  return { state, alerts };
}
