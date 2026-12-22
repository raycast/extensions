/**
 * Pure helpers for the Agent Usage widget: the gauge's reading text, its color
 * and the provider icons. Kept free of @raycast/api (a type-only import) so it
 * runs under `node --test`.
 */
import type { Color } from "@raycast/api";

import type { AgentId } from "./types.ts";
import { getWidgetUsageLevel } from "./widget-colors.ts";
import type { PercentageDisplayMode } from "./percentage-display.ts";

/** Provider logo shown in each gauge, from the extension's own assets. */
export const WIDGET_ICONS: Record<AgentId, string> = {
  // The widget tints every logo with one color, so two-tone brand art (the AIHubMix
  // disc, or a mark baked into its background) gets a single-color derivative.
  aihubmix: "aihubmix-icon.svg",
  amp: "amp-icon.svg",
  antigravity: "antigravity-icon.svg",
  claude: "claude-icon.svg",
  clinepass: "clinepass-icon.svg",
  codex: "codex-icon.svg",
  copilot: "copilot-icon.svg",
  cursor: "cursor-icon.svg",
  deepseek: "deepseek.svg",
  droid: "droid-icon.svg",
  gemini: "gemini-icon.png",
  grok: "grok-icon.svg",
  kimi: "kimi-icon.ico",
  minimax: "minimax-icon.svg",
  minimaxcn: "minimaxcn-icon.svg",
  mistral: "mistral-icon.png",
  "opencode-go": "opencode-go-icon.svg",
  openrouter: "openrouter-icon.svg",
  raycast: "raycast-icon.svg",
  synthetic: "synthetic-icon.svg",
  "vercel-token-pass": "vercel-token-pass-icon.svg",
  zai: "zai-icon.svg",
};

interface WidgetColorTokens {
  SecondaryText: Color.ColorLike;
  Green: Color.ColorLike;
  Yellow: Color.ColorLike;
  Red: Color.ColorLike;
}

const USAGE_COLORS = { green: "Green", yellow: "Yellow", red: "Red" } as const;

/**
 * The gauge, its ring and its reading share one Raycast color. Without a reading
 * the gauge is neutral: the provider icon stays secondary text.
 */
export function getWidgetUsageColor(percentRemaining: number | null, colors: WidgetColorTokens): Color.ColorLike {
  if (percentRemaining === null) return colors.SecondaryText;
  return colors[USAGE_COLORS[getWidgetUsageLevel(percentRemaining)]];
}

/** How full the gauge is drawn (0–1). In "used" mode it fills as quota is consumed; in "remaining" mode it drains. */
export function getWidgetFillFraction(percentRemaining: number, mode: PercentageDisplayMode): number {
  const remaining = clampPercent(percentRemaining);
  return (mode === "used" ? 100 - remaining : remaining) / 100;
}

/** "42% left" style label for the gauge, following the widget's display mode. */
export function formatWidgetPercent(percentRemaining: number, mode: PercentageDisplayMode): string {
  const remaining = clampPercent(percentRemaining);
  return `${Math.round(mode === "used" ? 100 - remaining : remaining)}% ${mode === "used" ? "used" : "left"}`;
}

/**
 * Recover the REMAINING percentage from a provider accessory text such as
 * "42%" or "57.5%". Accessory texts follow the extension-wide display mode,
 * so "used" texts are flipped back. Returns null for non-percent texts
 * (balances, "Not Configured", …).
 */
export function parseAccessoryRemainingPercent(text: string, accessoryMode: PercentageDisplayMode): number | null {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*%\s*$/.exec(text);
  if (!match) return null;
  const value = clampPercent(Number(match[1]));
  return accessoryMode === "used" ? 100 - value : value;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}
