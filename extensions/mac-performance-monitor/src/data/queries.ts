/**
 * Every query the extension runs against the Mac Performance Monitor database.
 * Grouping processes into apps happens in apps.ts.
 *
 * Facts about the database that shaped this file:
 * - Raw rows (`system_samples`, `process_samples`) are kept for as long as the
 *   app's "high-res age" setting says (2 hours by default). The charts read only
 *   this tier, and only offer ranges that fit inside it.
 * - A process row is written only when its numbers changed, or on a heartbeat
 *   once per `minute_bucket_seconds` (stored in the `meta` table).
 * - `disk_read` / `disk_written` per process are lifetime totals, not rates.
 * - Some columns are nullable: the app writes NULL when a reading was not taken
 *   (no fan on a fanless Mac, a sensor that was not read on that tick)
 */

import { executeSQL } from "@raycast/utils";
import os from "os";
import path from "path";
import { SystemHistoryPoint, SystemSnapshot } from "./types";

/** Where the native app keeps its database. executeSQL opens it read-only */
const DATABASE_PATH = path.join(
  os.homedir(),
  "Library/Application Support/MacPerformanceMonitor/macperfmonitor.sqlite",
);

// ---------------------------------------------------------------------------
// Latest system snapshot
// ---------------------------------------------------------------------------

/** The `system_samples` columns the extension reads, names as in the database */
interface RawSystemSample {
  timestamp: number;
  total_ram: number;
  free: number;
  wired: number;
  compressed: number;
  app_memory: number;
  cached_files: number;
  swap_used: number;
  pressure_level: number;
  pressure_percent: number;
  cpu_load: number;
  cpu_die: number | null;
  gpu_util: number | null;
  gpu_die: number | null;
  thermal_state: number | null;
  battery_present: number;
  battery_charge: number;
  battery_charging: number;
}

/** Maps the app's thermal state code onto a name. NULL means it was not read */
function parseThermalState(code: number | null): string {
  switch (code) {
    case 0:
      return "nominal";
    case 1:
      return "fair";
    case 2:
      return "serious";
    case 3:
      return "critical";
    default:
      return "unknown";
  }
}

/** Fetches the most recent system sample, or null if the table is empty */
export async function getLatestSnapshot(): Promise<SystemSnapshot | null> {
  const sql = `
    SELECT timestamp, total_ram, free, wired, compressed, app_memory, cached_files, swap_used,
      pressure_level, pressure_percent, cpu_load, cpu_die, gpu_util, gpu_die, thermal_state,
      battery_present, battery_charge, battery_charging
    FROM system_samples
    ORDER BY timestamp DESC
    LIMIT 1;
  `;
  const rows = await executeSQL<RawSystemSample>(DATABASE_PATH, sql);
  if (rows.length === 0) {
    return null;
  }
  const r = rows[0];

  return {
    timestamp: r.timestamp,
    totalRam: r.total_ram,
    freeRam: r.free,
    wiredRam: r.wired,
    compressedRam: r.compressed,
    appMemory: r.app_memory,
    cachedFiles: r.cached_files,
    swapUsed: r.swap_used,
    pressureLevel: r.pressure_level,
    pressurePercent: r.pressure_percent,
    cpuLoad: r.cpu_load,
    cpuDieTemp: r.cpu_die,
    gpuPercent: r.gpu_util,
    gpuDieTemp: r.gpu_die,
    thermalState: parseThermalState(r.thermal_state),
    batteryPresent: r.battery_present === 1,
    batteryCharge: r.battery_charge,
    batteryCharging: r.battery_charging === 1,
  };
}

// ---------------------------------------------------------------------------
// System history (for the charts)
// ---------------------------------------------------------------------------

/** How many points a history query aims for. The charts downsample further to 60 */
const HISTORY_TARGET_POINTS = 120;

/**
 * The narrowest chart bucket. With its window closed the app writes a raw sample
 * about every 10 s whatever its interval setting says, and is sometimes a few
 * seconds late (up to 17.7 s apart over two hours measured on 2026-11-20)
 */
const MIN_BUCKET_SECONDS = 20;

/** One row of the history query below. The nullable columns can average to NULL */
interface RawHistoryRow {
  bucket: number;
  cpu_percent: number;
  memory_pressure: number;
  gpu_percent: number | null;
  disk_read_mb: number;
  disk_write_mb: number;
  cpu_temp: number | null;
  gpu_temp: number | null;
  power_watts: number | null;
}

/**
 * A chart line needs a number for every point. A missing reading is drawn at 0,
 * so a gap in the recording shows up on the chart as a drop
 */
function missingAsZero(value: number | null): number {
  if (value === null) {
    return 0;
  }
  return value;
}

/** A history point for a bucket that has no samples: everything is 0 */
function emptyPoint(timestamp: number): SystemHistoryPoint {
  return {
    timestamp: timestamp,
    cpuPercent: 0,
    memoryPressure: 0,
    gpuPercent: 0,
    diskReadMb: 0,
    diskWriteMb: 0,
    cpuTemp: 0,
    gpuTemp: 0,
    powerWatts: 0,
  };
}

/**
 * Loads the history for a window from the raw `system_samples` table.
 *
 * The window is cut into equal buckets that each hold the average of the samples
 * inside them. Every bucket in the window gets a point, in time order, so the
 * charts space points by time: a stretch where nothing was recorded (the app was
 * not running, the Mac was asleep) stays at 0 and shows as a drop.
 *
 * Buckets are never narrower than MIN_BUCKET_SECONDS or two of the app's recording
 * intervals, whichever is longer, so a bucket is only empty when the app really
 * stopped recording, not just because it was narrower than the time between two samples
 */
export async function getSystemHistory(
  windowSeconds: number,
  rawIntervalSeconds: number,
): Promise<SystemHistoryPoint[]> {
  let bucketSeconds = Math.round(windowSeconds / HISTORY_TARGET_POINTS);
  if (bucketSeconds < MIN_BUCKET_SECONDS) {
    bucketSeconds = MIN_BUCKET_SECONDS;
  }
  if (bucketSeconds < 2 * rawIntervalSeconds) {
    bucketSeconds = 2 * rawIntervalSeconds;
  }
  const bucketCount = Math.round(windowSeconds / bucketSeconds);

  // CAST(timestamp / N AS INT) * N rounds each timestamp down to the start of its bucket
  const sql = `
    SELECT
      CAST(timestamp / ${bucketSeconds} AS INT) * ${bucketSeconds} AS bucket,
      avg(cpu_load * 100) AS cpu_percent,
      avg(pressure_percent) AS memory_pressure,
      avg(gpu_util) AS gpu_percent,
      avg(disk_read) / 1048576.0 AS disk_read_mb,
      avg(disk_write) / 1048576.0 AS disk_write_mb,
      avg(cpu_die) AS cpu_temp,
      avg(gpu_die) AS gpu_temp,
      avg(energy_power) AS power_watts
    FROM system_samples
    WHERE timestamp >= (SELECT MAX(timestamp) FROM system_samples) - ${windowSeconds}
    GROUP BY bucket
    ORDER BY bucket ASC;
  `;

  const rows = await executeSQL<RawHistoryRow>(DATABASE_PATH, sql);
  if (rows.length === 0) {
    return [];
  }

  // Start with an empty point for every bucket, ending at the newest bucket
  const lastBucket = rows[rows.length - 1].bucket;
  const firstBucket = lastBucket - (bucketCount - 1) * bucketSeconds;
  const points: SystemHistoryPoint[] = [];
  for (let i = 0; i < bucketCount; i++) {
    points.push(emptyPoint(firstBucket + i * bucketSeconds));
  }

  // Then put each recorded bucket into its slot. The query can return one partial
  // bucket older than the window's first slot; that one is skipped
  for (const r of rows) {
    const index = (r.bucket - firstBucket) / bucketSeconds;
    if (index < 0) {
      continue;
    }
    points[index] = {
      timestamp: r.bucket,
      cpuPercent: r.cpu_percent,
      memoryPressure: r.memory_pressure,
      gpuPercent: missingAsZero(r.gpu_percent),
      diskReadMb: r.disk_read_mb,
      diskWriteMb: r.disk_write_mb,
      cpuTemp: missingAsZero(r.cpu_temp),
      gpuTemp: missingAsZero(r.gpu_temp),
      powerWatts: missingAsZero(r.power_watts),
    };
  }
  return points;
}

// ---------------------------------------------------------------------------
// Recorded processes with their latest sample
// ---------------------------------------------------------------------------

/** One recorded process with its most recent values */
export interface ActiveProcess {
  pid: number;
  /** When the process started, in seconds since 1970 */
  startTime: number | null;
  name: string;
  executablePath: string | null;
  bundleId: string | null;
  architecture: string;
  isTranslated: boolean;
  memoryBytes: number;
  /** Percent of one core, so it can exceed 100 */
  cpuPercent: number;
  gpuPercent: number;
  energyImpact: number;
  /** Bytes read per second over the recent window (0 when only one sample exists) */
  diskReadRate: number;
  /** Bytes written per second over the recent window (0 when only one sample exists) */
  diskWriteRate: number;
}

/** One row of the query in getActiveProcesses */
interface RawActiveProcessRow {
  pid: number;
  start_time: number | null;
  name: string;
  executable_path: string | null;
  bundle_id: string | null;
  architecture: string;
  is_translated: number;
  phys_footprint: number;
  cpu_percent: number;
  gpu_percent: number;
  energy_impact: number;
  disk_read: number;
  disk_written: number;
  disk_read_prev: number;
  disk_written_prev: number;
  span: number;
}

/**
 * Loads every process that has a sample inside the recent window, with its latest values.
 *
 * Window size: the recorder writes a process row only when something changed, or
 * on a heartbeat once per `minute_bucket_seconds` (default 60, user configurable).
 * The window is one heartbeat plus slack so idle processes are not missed.
 * Processes that have since quit are removed later against the live process table,
 * by PID and start time.
 *
 * Disk rate: `disk_read` and `disk_written` are totals since the process started,
 * so the rate is (newest - oldest) / seconds between them
 */
export async function getActiveProcesses(): Promise<ActiveProcess[]> {
  // The "window_samples" part finds, per process, the newest and oldest sample in the
  // window. The main SELECT then joins the newest row (for current values), the oldest
  // row (for the disk rate), and the process's identity row
  const sql = `
    WITH window_samples AS (
      SELECT process_id, MAX(timestamp) AS max_ts, MIN(timestamp) AS min_ts
      FROM process_samples
      WHERE timestamp >= (SELECT MAX(timestamp) FROM process_samples)
        - (COALESCE((SELECT value FROM meta WHERE key = 'minute_bucket_seconds'), 60) + 15)
      GROUP BY process_id
    )
    SELECT
      p.pid,
      p.start_time,
      p.name,
      p.executable_path,
      p.bundle_id,
      p.architecture,
      p.is_translated,
      latest.phys_footprint,
      latest.cpu_percent,
      latest.gpu_percent,
      latest.energy_impact,
      latest.disk_read,
      latest.disk_written,
      oldest.disk_read AS disk_read_prev,
      oldest.disk_written AS disk_written_prev,
      (w.max_ts - w.min_ts) AS span
    FROM window_samples w
    JOIN process_samples latest ON latest.process_id = w.process_id AND latest.timestamp = w.max_ts
    JOIN process_samples oldest ON oldest.process_id = w.process_id AND oldest.timestamp = w.min_ts
    JOIN processes p ON p.id = w.process_id;
  `;

  const rows = await executeSQL<RawActiveProcessRow>(DATABASE_PATH, sql);

  const processes: ActiveProcess[] = [];
  for (const r of rows) {
    let diskReadRate = 0;
    let diskWriteRate = 0;
    if (r.span > 0) {
      diskReadRate = Math.max(0, (r.disk_read - r.disk_read_prev) / r.span);
      diskWriteRate = Math.max(0, (r.disk_written - r.disk_written_prev) / r.span);
    }

    processes.push({
      pid: r.pid,
      startTime: r.start_time,
      name: r.name,
      executablePath: r.executable_path,
      bundleId: r.bundle_id,
      architecture: r.architecture,
      isTranslated: r.is_translated === 1,
      memoryBytes: r.phys_footprint,
      cpuPercent: r.cpu_percent,
      gpuPercent: r.gpu_percent,
      energyImpact: r.energy_impact,
      diskReadRate: diskReadRate,
      diskWriteRate: diskWriteRate,
    });
  }
  return processes;
}
