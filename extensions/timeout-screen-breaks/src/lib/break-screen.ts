/** How the break screen looks; edited with the Customize Break Screen command. */
export interface BreakScreenStyle {
  /** Background color, or the upper color of a gradient. "#RRGGBB", like all colors here. */
  background: string;
  /** Lower color of the background gradient; null for a solid background. */
  backgroundEnd: string | null;
  text: string;
  /** Color of the progress bar or ring; null uses the accent color from System Settings. */
  accent: string | null;
  font: BreakScreenFont;
  textSize: "small" | "medium" | "large";
  progress: "bar" | "ring" | "none";
  showName: boolean;
  showMessage: boolean;
  showCountdown: boolean;
}

export type BreakScreenFont = "system" | "rounded" | "serif" | "monospaced";

export const DEFAULT_STYLE: BreakScreenStyle = {
  background: "#0D0F14",
  backgroundEnd: null,
  text: "#FFFFFF",
  accent: null,
  font: "system",
  textSize: "medium",
  progress: "bar",
  showName: true,
  showMessage: true,
  showCountdown: true,
};

/** One element of the break screen. All elements are centered horizontally. */
export interface ScreenItem {
  kind: "name" | "message" | "countdown" | "bar" | "ring" | "buttons";
  /** Bottom edge in points, relative to the center of the screen; positive is up. */
  y: number;
  width: number;
  height: number;
  /** For text elements. */
  fontSize?: number;
  /** The text to show; the countdown fills in its own. */
  text?: string;
}

/** Everything needed to draw a break screen, shared by the overlay and the preview so they always match. */
export interface ScreenSpec {
  background: string;
  backgroundEnd: string | null;
  text: string;
  accent: string | null;
  opacity: number;
  font: BreakScreenFont;
  /** Whether the background is dark, so the buttons should use their dark appearance. */
  dark: boolean;
  items: ScreenItem[];
}

export interface ScreenContent {
  name: string;
  message: string;
  durationSeconds: number;
  hasButtons: boolean;
  /** How much the background covers what is behind it, from 0 to 1; set in the extension preferences. */
  opacity: number;
}

const TEXT_SCALE = { small: 0.8, medium: 1, large: 1.25 };

/** Stacks the visible elements and centers the stack on the screen. */
export function buildScreen(style: BreakScreenStyle, content: ScreenContent): ScreenSpec {
  const scale = TEXT_SCALE[style.textSize];
  const rows: { item: Omit<ScreenItem, "y">; gapBefore: number }[] = [];

  if (style.showName) {
    rows.push({
      gapBefore: 0,
      item: { kind: "name", width: 900 * scale, height: 50 * scale, fontSize: 36 * scale, text: content.name },
    });
  }
  if (style.showMessage && content.message) {
    rows.push({
      gapBefore: 6 * scale,
      item: { kind: "message", width: 900 * scale, height: 64 * scale, fontSize: 20 * scale, text: content.message },
    });
  }
  if (style.progress === "ring") {
    rows.push({ gapBefore: 16 * scale, item: { kind: "ring", width: 300 * scale, height: 300 * scale } });
  } else {
    if (style.showCountdown) {
      rows.push({
        gapBefore: 0,
        item: { kind: "countdown", width: 700 * scale, height: 150 * scale, fontSize: 120 * scale },
      });
    }
    if (style.progress === "bar") {
      rows.push({ gapBefore: 17 * scale, item: { kind: "bar", width: 440 * scale, height: 6 * scale } });
    }
  }
  if (content.hasButtons) {
    // The buttons are standard macOS controls, which don't scale.
    rows.push({ gapBefore: 41 * scale, item: { kind: "buttons", width: 420, height: 36 } });
  }

  const total = rows.reduce((sum, row, index) => sum + row.item.height + (index > 0 ? row.gapBefore : 0), 0);
  const items: ScreenItem[] = [];
  let top = total / 2;
  rows.forEach(({ item, gapBefore }, index) => {
    if (index > 0) top -= gapBefore;
    const y = top - item.height;
    items.push({ ...item, y });
    if (item.kind === "ring" && style.showCountdown) {
      // Breaks of an hour or longer need room for "1:00:00".
      const fontSize = (content.durationSeconds >= 3600 ? 54 : 78) * scale;
      const height = fontSize * 1.25;
      items.push({ kind: "countdown", width: item.width, height, fontSize, y: y + (item.height - height) / 2 });
    }
    top = y;
  });

  return {
    background: style.background,
    backgroundEnd: style.backgroundEnd,
    text: style.text,
    accent: style.accent,
    opacity: content.opacity,
    font: style.font,
    dark: isDark(style.background),
    items,
  };
}

/** Normalizes "#rgb", "rgb", "#rrggbb" and "rrggbb" to "#RRGGBB"; undefined for anything else. */
export function parseHexColor(input: string): string | undefined {
  const match = input.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return undefined;
  const hex = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join("") : match[1];
  return `#${hex.toUpperCase()}`;
}

function isDark(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}

export type StyleChanges = Partial<BreakScreenStyle>;

export interface StyleOption {
  title: string;
  changes: StyleChanges;
}

/** Whether applying `option` would leave `style` as it is. */
export function isCurrent(option: StyleOption, style: BreakScreenStyle): boolean {
  return (Object.keys(option.changes) as (keyof BreakScreenStyle)[]).every((key) => option.changes[key] === style[key]);
}

function theme(title: string, background: string, backgroundEnd: string | null, text: string, accent: string | null) {
  return { title, changes: { background, backgroundEnd, text, accent } };
}

export const THEMES: StyleOption[] = [
  theme("Midnight", DEFAULT_STYLE.background, DEFAULT_STYLE.backgroundEnd, DEFAULT_STYLE.text, DEFAULT_STYLE.accent),
  theme("Ocean", "#0B2545", "#13637A", "#EAF6FF", "#5BC0EB"),
  theme("Forest", "#0F2A1D", "#2F5D43", "#F0F7EE", "#8FD694"),
  theme("Sunset", "#3A1C4A", "#B5485D", "#FFF1E6", "#FFB26B"),
  theme("Lavender", "#2A2350", "#6B5CA5", "#F5F0FF", "#C8B6FF"),
  theme("Black", "#000000", null, "#D6D6D6", "#8A8A8A"),
  theme("Paper", "#F6F1E7", null, "#3B3630", "#C0703F"),
  theme("Sky", "#DDEFFB", "#F9FCFF", "#1F3B57", "#2F80C2"),
];

export const BACKGROUND_COLORS: [string, string][] = [
  ["Midnight", "#0D0F14"],
  ["Black", "#000000"],
  ["Charcoal", "#2B2D31"],
  ["Navy", "#0B2545"],
  ["Teal", "#13637A"],
  ["Dark Green", "#0F2A1D"],
  ["Green", "#2F5D43"],
  ["Plum", "#3A1C4A"],
  ["Violet", "#6B5CA5"],
  ["Berry", "#B5485D"],
  ["Brown", "#4A3428"],
  ["Sand", "#F6F1E7"],
  ["Light Blue", "#DDEFFB"],
  ["White", "#FFFFFF"],
];

export const TEXT_COLORS: [string, string][] = [
  ["White", "#FFFFFF"],
  ["Light Gray", "#D6D6D6"],
  ["Cream", "#FFF1E6"],
  ["Ice", "#EAF6FF"],
  ["Mint", "#D8F3DC"],
  ["Dark Brown", "#3B3630"],
  ["Dark Blue", "#1F3B57"],
  ["Black", "#000000"],
];

export const ACCENT_COLORS: [string, string][] = [
  ["Blue", "#2F80C2"],
  ["Sky Blue", "#5BC0EB"],
  ["Green", "#8FD694"],
  ["Yellow", "#FFD166"],
  ["Orange", "#FFB26B"],
  ["Copper", "#C0703F"],
  ["Red", "#EF5B5B"],
  ["Pink", "#FF8FAB"],
  ["Lilac", "#C8B6FF"],
  ["Gray", "#8A8A8A"],
  ["White", "#FFFFFF"],
];
