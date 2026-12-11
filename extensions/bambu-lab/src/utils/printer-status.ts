import { Color, Icon } from "@raycast/api";
import { formatTemperature } from "./format";
import type { PrinterStatus } from "./types";

const states = new Map([
  ["IDLE", { label: "Idle", color: Color.SecondaryText }],
  ["PREPARE", { label: "Preparing", color: Color.Blue }],
  ["RUNNING", { label: "Printing", color: Color.Blue }],
  ["PAUSE", { label: "Paused", color: Color.Yellow }],
  ["FINISH", { label: "Finished", color: Color.Green }],
  ["FAILED", { label: "Failed", color: Color.Red }],
]);

export function getPrinterState(status?: PrinterStatus) {
  const state = status?.gcode_state;
  return (
    states.get(state ?? "") ?? {
      label: state || "Unavailable",
      color: state ? Color.SecondaryText : Color.Red,
    }
  );
}

export function hasActiveJob(status?: PrinterStatus) {
  return ["PREPARE", "RUNNING", "PAUSE"].includes(status?.gcode_state ?? "");
}

export function getPrinterLight(report?: PrinterStatus["lights_report"]) {
  if (Array.isArray(report)) {
    const light =
      report.find(({ node }) => node === "chamber_light") ?? report.find(({ node }) => node === "camera_light");
    return { node: light?.node ?? "chamber_light", on: light ? light.mode === "on" : undefined };
  }

  if (report === "on" || report === 1) return { node: "camera_light", on: true };
  if (report === "off" || report === 0) return { node: "camera_light", on: false };
  return { node: "chamber_light", on: undefined };
}

export function getPrintProgress(status?: PrinterStatus) {
  const progress = status?.mc_percent;
  if (
    !hasActiveJob(status) ||
    typeof progress !== "number" ||
    !Number.isFinite(progress) ||
    progress < 0 ||
    progress > 100
  ) {
    return undefined;
  }
  return { text: `${Math.round(progress)}%`, tooltip: "Print Progress" };
}

export function getTemperatures(status?: PrinterStatus) {
  const temperatures: { text: string; icon: Icon; tooltip: string }[] = [];
  const nozzle = status?.nozzle_temper;
  const bed = status?.bed_temper;

  if (typeof nozzle === "number" && Number.isFinite(nozzle)) {
    temperatures.push({ text: formatTemperature(nozzle), icon: Icon.Temperature, tooltip: "Nozzle Temperature" });
  }
  if (typeof bed === "number" && Number.isFinite(bed)) {
    temperatures.push({ text: formatTemperature(bed), icon: Icon.Layers, tooltip: "Bed Temperature" });
  }

  return temperatures;
}
