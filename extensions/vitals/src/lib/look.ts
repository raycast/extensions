import { Color, environment, Icon, Image } from "@raycast/api";
import { getFavicon, getProgressIcon } from "@raycast/utils";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** What Vitals measures, each with the colour its tab and menu bar readout wear. */
export type Reading =
  "cpu" | "memory" | "gpu" | "network" | "disk" | "temperature" | "fans" | "battery" | "power" | "agents";

/** Vitals' own colours, light and dark, as in the menu bar. */
const TINTS: Record<Reading, { light: string; dark: string }> = {
  cpu: { light: "#2A78D6", dark: "#4C9BF5" },
  memory: { light: "#5B49C9", dark: "#A79CF5" },
  gpu: { light: "#D4527F", dark: "#F07FA8" },
  network: { light: "#14966A", dark: "#2FCB98" },
  disk: { light: "#B98200", dark: "#F2B62B" },
  temperature: { light: "#DB5B26", dark: "#F58A4C" },
  fans: { light: "#0E8FA6", dark: "#45C8DD" },
  battery: { light: "#1E9E45", dark: "#30D158" },
  power: { light: "#C9433A", dark: "#F2776D" },
  agents: { light: "#7B3FE0", dark: "#B48CFF" },
};

/** One reading's colour for Raycast's current appearance. */
export function tint(reading: Reading): string {
  return environment.appearance === "dark" ? TINTS[reading].dark : TINTS[reading].light;
}

/** Each reading's own symbol, so no two rows of Check My Mac look alike. */
export const GLYPHS: Record<Reading, Icon> = {
  cpu: Icon.ComputerChip,
  memory: Icon.MemoryStick,
  gpu: Icon.Monitor,
  network: Icon.Network,
  disk: Icon.HardDrive,
  temperature: Icon.Temperature,
  fans: Icon.Wind,
  battery: Icon.Battery,
  power: Icon.Bolt,
  agents: Icon.Terminal,
};

export function glyph(reading: Reading, source: Icon = GLYPHS[reading]): Image.ImageLike {
  return { source, tintColor: tint(reading) };
}

/** An exact ring, filled to the share given (0 to 1), in a reading's colour or a state's. */
export function ring(share: number, color: string | Color): Image.Asset {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(share) ? share : 0));
  return getProgressIcon(clamped, color, { backgroundOpacity: 0.18 });
}

/** The colours of a state, never of a reading: plenty, getting short, nearly gone. */
export function stateColor(level: "fine" | "watch" | "act"): Color {
  return level === "act" ? Color.Red : level === "watch" ? Color.Orange : Color.Green;
}

// MARK: - App icons

const APP_FOLDERS = [
  "/Applications",
  "/Applications/Utilities",
  "/System/Applications",
  "/System/Applications/Utilities",
  join(homedir(), "Applications"),
];

const appPaths = new Map<string, string | null>();

/** Where an app of this name is installed, if it is in one of the usual folders. */
export function appPath(name?: string): string | undefined {
  if (!name) return undefined;
  if (!appPaths.has(name)) {
    const found = APP_FOLDERS.map((folder) => join(folder, `${name}.app`)).find((path) => existsSync(path));
    appPaths.set(name, found ?? null);
  }
  return appPaths.get(name) ?? undefined;
}

/** The app's own icon from its bundle, or the symbol given when there is no app to take it from. */
export function appIcon(
  name: string | undefined,
  path: string | undefined,
  fallback: Image.ImageLike,
): Image.ImageLike {
  const found = path ?? appPath(name);
  return found ? { fileIcon: found } : fallback;
}

// MARK: - AI tools

/** The site each tool's maker runs, for its icon. */
const TOOL_SITES: [RegExp, string][] = [
  [/claude/i, "https://claude.ai"],
  [/codex|openai|chatgpt/i, "https://chatgpt.com"],
  [/copilot|github/i, "https://github.com"],
  [/cursor/i, "https://cursor.com"],
  [/gemini/i, "https://gemini.google.com"],
  [/antigravity/i, "https://antigravity.google"],
  [/grok/i, "https://grok.com"],
  [/windsurf|codeium/i, "https://windsurf.com"],
  [/opencode/i, "https://opencode.ai"],
  [/ollama/i, "https://ollama.com"],
  [/kiro/i, "https://kiro.dev"],
  [/amp\b/i, "https://ampcode.com"],
  [/factory|droid/i, "https://factory.ai"],
  [/zed/i, "https://zed.dev"],
  [/augment|auggie/i, "https://augmentcode.com"],
  [/qwen/i, "https://qwen.ai"],
  [/kimi|moonshot/i, "https://kimi.com"],
  [/z\.ai|glm/i, "https://z.ai"],
  [/mistral|vibe/i, "https://mistral.ai"],
  [/perplexity/i, "https://perplexity.ai"],
];

/** A tool's own icon, fetched from its maker's site, or the symbol given if it has none. */
export function toolIcon(tool: string, fallback: Image.ImageLike = Icon.Stars): Image.ImageLike {
  const site = TOOL_SITES.find(([pattern]) => pattern.test(tool))?.[1];
  return site ? getFavicon(site, { fallback: typeof fallback === "string" ? fallback : Icon.Stars }) : fallback;
}
