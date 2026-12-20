// Chart palette: light and dark glass, one accent per metric, and status colors. Pure.

/**
 * One accent per metric, so a chart is recognizable across screens. Checked on 2026-12-14 for color-blind separation and
 * contrast in both modes. None is near the green, amber or red used for status.
 */
export type Metric = "cpu" | "gpu" | "memory" | "disk" | "network" | "power";
const ACCENT: Record<Metric, { light: string; dark: string }> = {
  cpu: { light: "#2867E4", dark: "#568EF9" },
  network: { light: "#C12F89", dark: "#E865AF" },
  disk: { light: "#0D92C4", dark: "#22A9DC" },
  gpu: { light: "#7139CB", dark: "#905DE6" },
  memory: { light: "#0C9981", dark: "#0FB69D" },
  // Power has no hue of its own: its charts stack the CPU and GPU colors, and its total is plain ink.
  power: { light: "#5A6273", dark: "#A3ABBD" },
};

export type Appearance = "light" | "dark";

export type ChartTheme = {
  appearance: Appearance;
  fg: string;
  muted: string;
  faint: string;
  track: string;
  hairline: string;
  /** How much white the glass holds at its top and bottom edge, and in its highlight. 0 to 1. */
  glassTop: number;
  glassBottom: number;
  specular: number;
  ok: string;
  warn: string;
  /** Amber for large fills: the text-safe `warn` turns brown on light glass. */
  warnFill: string;
  crit: string;
  accent: string;
};

export const accentOf = (metric: Metric, appearance: Appearance) => ACCENT[metric][appearance];

export function chartTheme(appearance: Appearance, metric: Metric = "cpu"): ChartTheme {
  const dark = appearance === "dark";
  return {
    appearance,
    fg: dark ? "#F2F4F8" : "#14171F",
    muted: dark ? "#A3ABBD" : "#5A6273",
    // Decoration only (guide lines, dashes): text uses `muted`, which stays readable on glass.
    faint: dark ? "rgba(255,255,255,0.38)" : "rgba(20,23,31,0.38)",
    track: dark ? "rgba(255,255,255,0.10)" : "rgba(20,23,31,0.08)",
    hairline: dark ? "rgba(255,255,255,0.16)" : "rgba(20,23,31,0.10)",
    glassTop: dark ? 0.09 : 0.75,
    glassBottom: dark ? 0.02 : 0.4,
    specular: dark ? 0.22 : 0.9,
    ok: dark ? "#4ADE80" : "#16A34A",
    warn: dark ? "#FBBF24" : "#A16207",
    warnFill: dark ? "#FBBF24" : "#E0A200",
    crit: dark ? "#F87171" : "#DC2626",
    accent: accentOf(metric, appearance),
  };
}

export type Level = "normal" | "high" | "critical";
export type Thresholds = { high: number; critical: number };

export const levelOf = (value: number, t: Thresholds): Level =>
  value >= t.critical ? "critical" : value >= t.high ? "high" : "normal";

/** The word that always goes with a status color, so color never carries the meaning alone. */
export const LEVEL_WORD: Record<Level, string> = { normal: "Normal", high: "High", critical: "Critical" };

/** Fill for a meter: the metric's accent until it needs attention. */
export const levelColor = (t: ChartTheme, level: Level): string =>
  level === "critical" ? t.crit : level === "high" ? t.warnFill : t.accent;
