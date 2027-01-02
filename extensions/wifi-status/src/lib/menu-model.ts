import { onWifi, recentSpeedTest, wifiUnavailable, type Metered } from "./diagnose";
import { rateGrade } from "./thresholds";
import { buildMainModel, lowerFirst, type MetaRow, mbps } from "./model";
import { networkKey } from "./network";
import type { Readings, SpeedResult, Tone } from "./types";

const SPEED_TITLE_MS = 10 * 60 * 1000;

export interface MenuModel {
  /** Text next to the icon: the last speed test for 10 minutes after it ran, else nothing. */
  title: string | undefined;
  tone: Tone;
  /** Signal bars 0-3, or null when not on Wi-Fi or without a signal reading. */
  bars: number | null;
  /** On Wi-Fi, but no signal reading: a plain Wi-Fi icon, never bars or the cable icon. */
  wifiNoReading: boolean;
  vpn: boolean;
  headline: string;
  numbers: MetaRow[];
  speedLine: string;
  tooltip: string;
}

export function bars(rssi: number | null | undefined): number | null {
  if (rssi === null || rssi === undefined) return null;
  // Same split as the signal rule: 3 bars green (≥ −60), 2 orange (≥ −67), 1–0 red.
  if (rssi >= -60) return 3;
  if (rssi >= -67) return 2;
  if (rssi >= -80) return 1;
  return 0;
}

export function speedTitle(s: SpeedResult | null, now: number, key?: string | null): string | undefined {
  if (!s || now - s.at > SPEED_TITLE_MS || s.downloadMbps === null) return undefined;
  // Another network's speed never sits in the menu bar title (it was measured elsewhere).
  if (key !== undefined && (key === null || s.networkKey !== key)) return undefined;
  return `${mbps(s.downloadMbps).replace(" Mbps", "")}/${mbps(s.uploadMbps)}`;
}

/** The speed test's tone in the menu: only a test that counts for the verdict (this network, last hour). */
export function speedTone(r: Readings, s: SpeedResult | null): Tone | undefined {
  if (!s) return undefined;
  return recentSpeedTest({ ...r, lastSpeedTest: s }) ? rateGrade(s.grade) : undefined;
}

export function speedLine(s: SpeedResult | null, now: number): string {
  if (!s) return "No speed test yet";
  const mins = Math.round((now - s.at) / 60000);
  const ago =
    mins < 1
      ? "just now"
      : mins < 120 // "95 min ago" up to two hours
        ? `${mins} min ago`
        : mins < 1440
          ? `${Math.round(mins / 60)} h ago`
          : `${Math.round(mins / 1440)} d ago`;
  return `${mbps(s.downloadMbps)} down, ${mbps(s.uploadMbps)} up, bufferbloat ${s.grade ?? "–"}, ${ago}`;
}

export function buildMenuModel(r: Readings, lastSpeed: SpeedResult | null, now = Date.now()): MenuModel {
  // The same verdict and layer rows as the main list ("Working fine…" included), with a status word on
  // every row that isn't green, so the color is never the only signal.
  const m = buildMainModel(r, [], () => "");
  const d = m.diagnosis;
  return {
    title: speedTitle(lastSpeed, now, r.cachedKey ?? networkKey(r)),
    // The verdict row's tone (a red reading raises "Working fine" to the accent), the same as the main list.
    tone: m.verdict.tone ?? d.tone,
    // Wi-Fi without readings keeps the Wi-Fi icon (no bars), never the cable icon.
    bars: wifiUnavailable(r) ? null : onWifi(r) ? bars(r.wifi?.rssi) : null,
    wifiNoReading: wifiUnavailable(r),
    vpn: Boolean(r.vpn?.active),
    headline: m.verdict.copyValue,
    numbers: m.layers.map((l) => ({
      label: l.title,
      // A problem row shows its tag (it names the reading, "Ping 140 ms"); the rest show their one number.
      // The row's number, like every other row; the accent icon carries the problem.
      // A problem row names its problem reading (the tag: "Loss 10 %"), never a healthy ping in the accent.
      // The row's number first (as in the list); when the problem is another reading, it follows: "11 ms, loss 10 %".
      text:
        (l.tone === "orange" || l.tone === "red") && l.tag && l.subtitle && !l.tag.includes(l.subtitle)
          ? `${l.subtitle}, ${lowerFirst(l.tag)}`
          : (l.subtitle ?? ""),
      // Quiet readings (fine for what you do) stay neutral, as in the list (impact rule).
      tone: l.quiet ? undefined : l.tone,
    })),
    speedLine: speedLine(lastSpeed, now),
    tooltip: `Wi-Fi Status: ${m.verdict.copyValue}`,
  };
}

export type AutoSpeedSetting = "off" | "new" | "always";

/**
 * Whether joining this network should start a background speed test: the setting allows it, the connection is
 * known to be unmetered (a metered or unknown one never starts a test unasked), and this network had no automatic
 * test in the last hour.
 */
export function shouldAutoTest(args: {
  setting: AutoSpeedSetting;
  changed: boolean;
  known: boolean;
  metered: Metered;
  lastAutoRun: number | undefined;
  now: number;
}): boolean {
  if (args.setting === "off" || !args.changed || args.metered !== "unmetered") return false;
  if (args.setting === "new" && args.known) return false;
  return args.lastAutoRun === undefined || args.now - args.lastAutoRun >= 60 * 60 * 1000;
}
