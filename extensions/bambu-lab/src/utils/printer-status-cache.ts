import { Cache } from "@raycast/api";
import { createHash } from "node:crypto";
import { readPrinterStatus, type ReadPrinterStatusOptions } from "./mqtt";
import type { AMSReport, PrinterConnection, PrinterStatus } from "./types";

export const PRINTER_STATUS_CACHE_TTL_MS = 30_000;

type PrinterPreview = Pick<
  PrinterStatus,
  | "gcode_state"
  | "mc_percent"
  | "mc_remaining_time"
  | "layer_num"
  | "total_layer_num"
  | "subtask_name"
  | "nozzle_temper"
  | "bed_temper"
  | "lights_report"
  | "ams"
>;

interface CachedPrinterPreview {
  status: PrinterPreview;
  savedAt: number;
}

const cache = new Cache({ namespace: "printer-status", capacity: 128 * 1024 });

function getKey(printer: PrinterConnection) {
  return createHash("sha256")
    .update(JSON.stringify([printer.ipAddress, printer.serialNumber]))
    .digest("hex");
}

export function getCachedPrinterPreview(printer: PrinterConnection): CachedPrinterPreview | undefined {
  try {
    const value = cache.get(getKey(printer));
    if (!value) return undefined;

    const cached: CachedPrinterPreview | null = JSON.parse(value);
    if (Number.isFinite(cached?.savedAt) && typeof cached?.status?.gcode_state === "string") return cached;
  } catch {
    // A missing or unreadable cache entry can be refreshed from the printer.
  }
}

function getPreviewAMS(ams?: AMSReport | null): AMSReport | null {
  if (!Array.isArray(ams?.ams)) return null;

  return {
    ams: ams.ams.map(({ id, tray }) => ({
      id,
      tray: Array.isArray(tray)
        ? tray.map(({ id, tray_type, tray_color }) => ({ id, tray_type, tray_color }))
        : undefined,
    })),
  };
}

export async function readAndCachePrinterStatus(printer: PrinterConnection, options?: ReadPrinterStatusOptions) {
  const status = await readPrinterStatus(printer, options);
  if (!status) return undefined;

  const {
    gcode_state,
    mc_percent,
    mc_remaining_time,
    layer_num,
    total_layer_num,
    subtask_name,
    nozzle_temper,
    bed_temper,
    ams,
  } = status;
  const previous = status.msg === 1 ? getCachedPrinterPreview(printer)?.status : undefined;
  const previousAMS = ams !== null && !Array.isArray(ams?.ams) ? previous?.ams : undefined;
  const lights_report = status.lights_report ?? previous?.lights_report;
  const preview: CachedPrinterPreview = {
    status: {
      gcode_state,
      mc_percent,
      mc_remaining_time,
      layer_num,
      total_layer_num,
      subtask_name,
      nozzle_temper,
      bed_temper,
      lights_report,
      ams: previousAMS ?? getPreviewAMS(ams),
    },
    savedAt: Date.now(),
  };

  try {
    cache.set(getKey(printer), JSON.stringify(preview));
  } catch {
    // A cache write failure does not invalidate the live status.
  }

  return { ...status, lights_report, ams: previousAMS ?? ams };
}
