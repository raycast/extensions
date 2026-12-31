// How far a scan is, forecast from how long the same request took before.
// Pure, so the tests call what the commands draw.

/** The share the forecast shows when the expected time is up. */
const AT_EXPECTED = 0.85;
/** Never claimed: only Mint's answer finishes the bar. */
const CEILING = 0.99;

/**
 * Discovery has no known total. Estimate its overall progress from the recent
 * duration of the same request, not the native rule weights. Start at zero and
 * advance evenly through the expected duration, leaving room for slower runs.
 * This only draws a forecast: it never delays a result or finishes a request.
 */
export function scanEstimatedFraction(seconds: number, expected: number): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(expected) || seconds <= 0 || expected <= 0) return 0;
  const elapsed = seconds / expected;
  if (elapsed <= 1) return AT_EXPECTED * elapsed;
  return AT_EXPECTED + (CEILING - AT_EXPECTED) * (1 - Math.exp(-(elapsed - 1)));
}

/** What to expect from the recent runs: the slowest of them, so a slow run is the one planned for. */
export function expectedSeconds(recent: number[], fallback: number): number {
  const valid = recent.filter((value) => Number.isFinite(value) && value > 0);
  return valid.length ? Math.max(...valid) : fallback;
}

/** What a request's progress file says, as Mint 1.0.81 to 1.1.2 write it. */
export type ProgressReport = { fraction?: unknown; files?: unknown; phase?: unknown };

/** The forecast shown for one tick, with Mint's latest phase and count. */
export type ProgressStep = { fraction: number; files?: number; phase?: string };

/**
 * One tick of a scan's progress. Mint's `fraction` is never shown: it is a
 * weighted share of rules, not of files or time, and a cleanup scan sits at
 * 0.54 for a minute while the copies scan counts from zero. The bar is the
 * forecast from recent durations, marked estimated; the report supplies only
 * where Mint is and how many files it has read.
 */
export function progressStep(
  previous: ProgressStep,
  report: ProgressReport | undefined,
  seconds: number,
  expected: number,
): ProgressStep {
  let { files, phase } = previous;
  if (report && typeof report.fraction === "number") {
    files =
      typeof report.files === "number" && Number.isSafeInteger(report.files) && report.files >= 0
        ? report.files
        : undefined;
    phase = typeof report.phase === "string" && report.phase.trim() ? report.phase : undefined;
  }
  return { fraction: Math.max(previous.fraction, scanEstimatedFraction(seconds, expected)), files, phase };
}

/**
 * How a run's rows are struck: a tick every `pace` ms, never faster than the
 * eye can follow (50 ms), and `batch` rows a tick, so a list of any length is
 * struck in about two seconds. One row a tick held 1,791 files on screen for
 * 90 s after Mint had finished them in 10 (2026-11-10).
 */
export function strikePlan(total: number): { pace: number; batch: number } {
  const rows = Number.isFinite(total) && total >= 1 ? Math.floor(total) : 1;
  const pace = Math.round(Math.min(180, Math.max(50, 2000 / rows)));
  return { pace, batch: Math.max(1, Math.ceil((rows * pace) / 2000)) };
}

/**
 * How far a clean is, for its bar: the share of rows Mint has named as removed (`settled` in the request's progress
 * file), or the forecast from recent cleans, whichever is further. Mint names a row only once it is fully removed,
 * and asks every row again first (16 s of 59 for 104 rows on 2026-11-23): with the count alone the bar stood still
 * at "0 of 104" through all of it. Only Mint's answer finishes the bar.
 */
export function runFraction(settled: number, total: number, seconds: number, expected: number): number {
  const counted = total > 0 && settled > 0 ? Math.min(1, settled / total) : 0;
  return Math.min(CEILING, Math.max(counted, scanEstimatedFraction(seconds, expected)));
}
