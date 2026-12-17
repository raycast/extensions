import { Cache } from "@raycast/api";
import { createHash } from "node:crypto";
import { readPrinterStatus, type ReadPrinterStatusOptions } from "./mqtt";
import { hasActiveJob } from "./printer-status";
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
    .update(
      JSON.stringify(
        printer.connection === "cloud"
          ? [printer.ipAddress, printer.serialNumber, printer.cloudUsername]
          : [printer.ipAddress, printer.serialNumber],
      ),
    )
    .digest("hex");
}

export function removeCachedPrinterPreview(printer: PrinterConnection) {
  cache.remove(getKey(printer));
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
  const report = await readPrinterStatus(printer, options);
  if (!report) return undefined;

  const previous = report.msg === 1 ? getCachedPrinterPreview(printer)?.status : undefined;
  const previousAMS = report.ams !== null && !Array.isArray(report.ams?.ams) ? previous?.ams : undefined;
  const newJob =
    previous &&
    hasActiveJob(report) &&
    (!hasActiveJob(previous) ||
      (previous.subtask_name && report.subtask_name && previous.subtask_name !== report.subtask_name));
  const status = {
    ...previous,
    ...(newJob && {
      mc_percent: undefined,
      mc_remaining_time: undefined,
      layer_num: undefined,
      total_layer_num: undefined,
      subtask_name: undefined,
    }),
    ...report,
    ams: previousAMS ?? report.ams,
  };

  const {
    gcode_state,
    mc_percent,
    mc_remaining_time,
    layer_num,
    total_layer_num,
    subtask_name,
    nozzle_temper,
    bed_temper,
    lights_report,
    ams,
  } = status;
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
      ams: getPreviewAMS(ams),
    },
    savedAt: Date.now(),
  };

  try {
    cache.set(getKey(printer), JSON.stringify(preview));
  } catch {
    // A cache write failure does not invalidate the live status.
  }

  return status;
}
