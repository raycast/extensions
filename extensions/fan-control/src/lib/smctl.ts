import { LaunchType, getPreferenceValues, launchCommand } from "@raycast/api";
import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DEFAULT_BINARY_PATHS = [
  "/opt/homebrew/bin/smctl",
  "/usr/local/bin/smctl",
];

export const INSTALL_SMCTL_COMMAND = "brew install leaperone/smctl/smctl";
export const INSTALL_DAEMON_COMMAND = "sudo smctl daemon install";

export type FanMode = "auto" | "manual" | string;

export interface Fan {
  readonly index: number;
  readonly actualRPM: number;
  readonly targetRPM: number;
  readonly minimumRPM: number;
  readonly maximumRPM: number;
  readonly mode: FanMode;
}

export interface FanSnapshot {
  readonly fans: readonly Fan[];
  readonly hottestSensorCelsius: number | undefined;
  readonly timestamp: string;
}

export type FanProfile = "auto" | "quiet" | "full";

export class SmctlNotFoundError extends Error {
  constructor() {
    super(`smctl binary not found. Install it with: ${INSTALL_SMCTL_COMMAND}`);
    this.name = "SmctlNotFoundError";
  }
}

export class DaemonNotRunningError extends Error {
  constructor() {
    super(
      `smctld daemon is not running. Install it with: ${INSTALL_DAEMON_COMMAND}`,
    );
    this.name = "DaemonNotRunningError";
  }
}

function resolveBinaryPath(): string {
  const { smctlPath } = getPreferenceValues<Preferences>();
  const candidates = smctlPath?.trim()
    ? [smctlPath.trim()]
    : DEFAULT_BINARY_PATHS;
  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // try next candidate
    }
  }
  throw new SmctlNotFoundError();
}

async function runSmctl(
  args: readonly string[],
  timeoutMs = 15_000,
): Promise<string> {
  const binary = resolveBinaryPath();
  try {
    const { stdout } = await execFileAsync(binary, [...args], {
      timeout: timeoutMs,
    });
    return stdout;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("smctld is not running")) {
      throw new DaemonNotRunningError();
    }
    throw new Error(`smctl ${args.join(" ")} failed: ${message}`);
  }
}

function parseFan(raw: unknown, position: number): Fan {
  if (typeof raw !== "object" || raw === null) {
    throw new Error(
      `Unexpected fan entry at position ${position} in smctl output`,
    );
  }
  const record = raw as Record<string, unknown>;
  const numeric = (field: string): number => {
    const value = record[field];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(
        `Fan field "${field}" missing or not a number in smctl output`,
      );
    }
    return value;
  };
  return {
    index: numeric("index"),
    actualRPM: numeric("actualRPM"),
    targetRPM: numeric("targetRPM"),
    minimumRPM: numeric("minimumRPM"),
    maximumRPM: numeric("maximumRPM"),
    mode: typeof record.mode === "string" ? record.mode : "unknown",
  };
}

function parseHottestSensor(temperatures: unknown): number | undefined {
  if (!Array.isArray(temperatures)) {
    return undefined;
  }
  const readings = temperatures
    .map((entry) =>
      typeof entry === "object" && entry !== null
        ? (entry as Record<string, unknown>).celsius
        : undefined,
    )
    .filter(
      (celsius): celsius is number =>
        typeof celsius === "number" && celsius > 0,
    );
  return readings.length > 0 ? Math.max(...readings) : undefined;
}

/**
 * Reads fans and temperatures via `smctl sensors --json`.
 * This is the read path: it needs neither the daemon nor root.
 */
export async function getFanSnapshot(): Promise<FanSnapshot> {
  const stdout = await runSmctl(["sensors", "--json"]);
  const parsed: unknown = JSON.parse(stdout);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Unexpected smctl sensors output: not a JSON object");
  }
  const record = parsed as Record<string, unknown>;
  const rawFans = Array.isArray(record.fans) ? record.fans : [];
  return {
    fans: rawFans.map(parseFan),
    hottestSensorCelsius: parseHottestSensor(record.temperatures),
    timestamp:
      typeof record.timestamp === "string"
        ? record.timestamp
        : new Date().toISOString(),
  };
}

/**
 * Sets a manual RPM target. Requires the smctld daemon (writes go through it).
 * When fanIndex is omitted, all fans get the same target.
 */
export async function setFanSpeed(
  rpm: number,
  fanIndex?: number,
): Promise<void> {
  if (!Number.isInteger(rpm) || rpm < 0) {
    throw new Error(`Invalid RPM value: ${rpm}`);
  }
  const fanArgs = fanIndex === undefined ? [] : ["--fan", String(fanIndex)];
  await runSmctl(["fan", "set", String(rpm), ...fanArgs]);
  await refreshToggleSubtitle();
}

/**
 * Applies a fan profile. "auto" returns control to macOS. Requires the daemon.
 * `timeoutMs` shortens the smctl call, e.g. inside a widget action.
 */
export async function setFanProfile(
  profile: FanProfile,
  options: { refreshToggle?: boolean; timeoutMs?: number } = {},
): Promise<void> {
  await runSmctl(["fan", "profile", profile], options.timeoutMs);
  if (options.refreshToggle !== false) {
    await refreshToggleSubtitle();
  }
}

/**
 * Asks the Toggle Fan Speed command to re-read the fans and update its
 * subtitle. Ignored when that command is disabled or not yet activated.
 */
export async function refreshToggleSubtitle(): Promise<void> {
  try {
    await launchCommand({ name: "toggle-fans", type: LaunchType.Background });
  } catch {
    // The toggle command is optional; its interval refresh catches up.
  }
}

export function formatRPM(rpm: number): string {
  return `${Math.round(rpm).toLocaleString("en-US")} RPM`;
}

/** Speed as a whole percentage of the fan's maximum RPM, clamped to 0–100. */
export function percentOfMax(rpm: number, maximumRPM: number): number {
  if (!Number.isFinite(rpm) || maximumRPM <= 0) {
    return 0;
  }
  return Math.round(Math.min(Math.max(rpm / maximumRPM, 0), 1) * 100);
}

/** True when at least one fan is under manual control (not macOS). */
export function isAnyFanManual(fans: readonly Fan[]): boolean {
  return fans.some((fan) => fan.mode === "manual");
}

export interface RPMRange {
  readonly min: number;
  readonly max: number;
}

/**
 * The RPM range a request must satisfy: the selected fan's own range, or the
 * intersection of every fan's range when targeting all fans. Returns undefined
 * when no fans are known (nothing to validate against).
 */
export function allowedRange(
  fans: readonly Fan[],
  fanIndex?: number,
): RPMRange | undefined {
  const targeted =
    fanIndex === undefined
      ? fans
      : fans.filter((fan) => fan.index === fanIndex);
  if (targeted.length === 0) {
    return undefined;
  }
  return {
    min: Math.max(...targeted.map((fan) => fan.minimumRPM)),
    max: Math.min(...targeted.map((fan) => fan.maximumRPM)),
  };
}

export type ToggleTarget = "full" | "quiet";

export interface ToggleState {
  readonly current: "Auto" | "Max" | "Manual";
  readonly next: "Auto" | "Max" | "Quiet";
  /**
   * Shown next to the command in Raycast, e.g. "Auto · 31% → Max". The % is
   * the highest target (not actual) speed: fans need seconds to spin up, and
   * the target already shows where they are going.
   */
  readonly subtitle: string;
}

/** Current fan state and what Toggle Fan Speed will switch to. */
export function describeToggle(
  fans: readonly Fan[],
  manualProfile: ToggleTarget,
): ToggleState {
  const manualCount = fans.filter((fan) => fan.mode === "manual").length;
  // "Max" only when every fan is manual at its maximum; a mix of manual and
  // auto fans (possible through the per-fan form) is "Manual".
  const allAtMax =
    fans.length > 0 &&
    fans.every(
      (fan) => fan.mode === "manual" && fan.targetRPM >= fan.maximumRPM - 50,
    );
  const current = manualCount === 0 ? "Auto" : allAtMax ? "Max" : "Manual";
  const next =
    current !== "Auto" ? "Auto" : manualProfile === "quiet" ? "Quiet" : "Max";
  const highest = fans.length
    ? Math.max(
        ...fans.map((fan) => percentOfMax(fan.targetRPM, fan.maximumRPM)),
      )
    : 0;
  return { current, next, subtitle: `${current} · ${highest}% → ${next}` };
}

/** The profile that takes the fans to `state.next`, as Toggle Fan Speed does. */
export function profileForToggle(
  state: ToggleState,
  manualProfile: ToggleTarget,
): FanProfile {
  return state.next === "Auto" ? "auto" : manualProfile;
}

export interface FanGauge {
  readonly id: string;
  /** "Fan 1 · Auto": the fan and its control mode. */
  readonly title: string;
  /** Actual speed, e.g. "1,533 RPM". */
  readonly value: string;
  /** Actual speed / maximum RPM, from 0 to 1; undefined without a reading. */
  readonly fraction: number | undefined;
  /** "40% of 5,348 RPM"; undefined without a reading. */
  readonly subtitle: string | undefined;
  /** Target speed and the raw smctl mode, e.g. "Target 2,145 RPM · mode: auto". */
  readonly tooltip: string;
  readonly isManual: boolean;
}

/** One widget gauge for a fan: actual RPM as a fraction of its maximum. */
export function describeFanGauge(fan: Fan): FanGauge {
  const isManual = fan.mode === "manual";
  const hasReading = Number.isFinite(fan.actualRPM) && fan.maximumRPM > 0;
  return {
    id: `fan-${fan.index}`,
    title: `Fan ${fan.index + 1} · ${isManual ? "Manual" : "Auto"}`,
    value: formatRPM(fan.actualRPM),
    fraction: hasReading
      ? Math.min(Math.max(fan.actualRPM / fan.maximumRPM, 0), 1)
      : undefined,
    subtitle: hasReading
      ? `${percentOfMax(fan.actualRPM, fan.maximumRPM)}% of ${formatRPM(fan.maximumRPM)}`
      : undefined,
    tooltip: `Target ${formatRPM(fan.targetRPM)} · mode: ${fan.mode}`,
    isManual,
  };
}
