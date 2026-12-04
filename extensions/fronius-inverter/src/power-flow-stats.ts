import { formatCompactPower } from "./format";
import { powerFlowOhmpilots } from "./model";
import type { PowerFlowRealtimeDataResponse, SiteData } from "./types";

export type ReadingGroup = "solar" | "grid" | "home" | "battery" | "temperature" | "heater";

export interface WidgetReading {
  id: string;
  group: ReadingGroup;
  title: string;
  amount: number;
  value: string;
}

type FlowData = PowerFlowRealtimeDataResponse["Body"]["Data"];
function measured(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validCharge(value: unknown): value is number {
  return measured(value) && value >= 0 && value <= 100;
}

export function powerFlowStats(site: SiteData, inverters: FlowData["Inverters"] = {}): WidgetReading[] {
  const stats: WidgetReading[] = [];
  for (const [group, title, watts] of [
    ["solar", "Solar", site.P_PV],
    ["grid", site.P_Grid && site.P_Grid < 0 ? "Exporting" : site.P_Grid ? "Importing" : "Grid", site.P_Grid],
    ["home", "Home", site.P_Load],
  ] as const) {
    if (!measured(watts)) continue;
    const sign = group === "grid" && watts !== 0 ? (watts < 0 ? "−" : "+") : "";
    stats.push({
      id: group,
      group,
      title,
      amount: group === "home" ? Math.abs(watts) : watts,
      value: sign + formatCompactPower(watts),
    });
  }
  function addBattery(id: string, title: string, charge: number) {
    stats.push({
      id,
      group: "battery",
      title,
      amount: charge,
      value: Math.round(charge) + "%",
    });
  }
  if (validCharge(site.StateOfCharge_Relative)) {
    addBattery("battery", "Battery", site.StateOfCharge_Relative);
  } else {
    const devices = Object.entries(inverters);
    for (const [id, inverter] of devices) {
      if (validCharge(inverter?.SOC))
        addBattery("battery/" + id, devices.length === 1 ? "Battery" : "Battery " + id, inverter.SOC);
    }
  }
  return stats;
}

export function hotWaterStats(data: FlowData): WidgetReading[] {
  const heaters = powerFlowOhmpilots(data);
  const readings: WidgetReading[] = [];
  for (const { id, temperatureCelsius, powerWatts } of heaters) {
    const suffix = heaters.length === 1 ? "" : " " + id;
    if (measured(temperatureCelsius)) {
      readings.push({
        id: "temperature/" + id,
        group: "temperature",
        title: "Tank sensor" + suffix,
        amount: temperatureCelsius,
        value: Number(temperatureCelsius.toFixed(1)) + " °C",
      });
    }
    if (measured(powerWatts)) {
      readings.push({
        id: "heater/" + id,
        group: "heater",
        title: "Heater" + suffix,
        amount: powerWatts,
        value: formatCompactPower(powerWatts)!,
      });
    }
  }
  return readings;
}
