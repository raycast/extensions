// The Bluetooth card: the emptiest battery first, then every one in a row. Pure.
import { percent } from "../core/format";
import { type BatteryPart, type BatteryRow } from "../parsers/bluetooth";
import { type Card, type Fact, type MeterRow, ROW_H, card, headline, meterRows } from "./card";
import { type ChartTheme, type Level, levelColor } from "./theme";

/** As for this Mac's own battery. One that charges needs nothing from the user. */
export const batteryLevel = (b: BatteryPart): Level =>
  b.charging || b.percent > 20 ? "normal" : b.percent <= 10 ? "critical" : "high";

const ROWS_Y = 106;
/** More would push the list below out of sight. */
export const MOST_BATTERIES = 6;

export function bluetoothCard(t: ChartTheme, c: { rows: BatteryRow[]; connected: number }): Card {
  const [lowest] = c.rows;
  const level = batteryLevel(lowest.part);
  const word = level === "normal" ? undefined : level === "critical" ? "Very low" : "Low";
  const amount = (b: BatteryPart) => `${percent(b.percent)}${b.charging ? ", charging" : ""}`;
  // A single battery is already the headline.
  const rows = (c.rows.length > 1 ? c.rows.slice(0, MOST_BATTERIES) : []).map((r): MeterRow => ({
    label: r.label,
    value: amount(r.part),
    fill: r.part.percent / 100,
    color: levelColor(t, batteryLevel(r.part)),
  }));
  const facts: Fact[] = [{ label: "Connected", value: String(c.connected) }];
  return card(
    t,
    rows.length ? ROWS_Y + rows.length * ROW_H + 6 : 104,
    headline(t, {
      value: String(lowest.part.percent),
      unit: "%",
      note: lowest.part.charging ? `${lowest.label}, charging` : lowest.label,
      level,
      word,
      facts,
      fill: lowest.part.percent / 100,
    }) + meterRows(t, ROWS_Y, rows),
    `${c.rows.length > 1 ? "Lowest Bluetooth battery" : "Bluetooth battery"}: ${lowest.label}, ${amount(lowest.part)}${word ? `, ${word.toLowerCase()}` : ""}.${rows
      .slice(1)
      .map((r) => ` ${r.label} ${r.value}.`)
      .join("")}`,
  );
}
