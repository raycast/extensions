/**
 * Resolves Raycast `Image.ImageLike` values to inline HTML for the preview.
 *
 * Raycast's own icon set is not distributable, so `Icon.*` values are drawn with the closest Lucide icon
 * (`@iconify-json/lucide`). Shapes therefore differ from Raycast's glyphs; size, position and tint are what matter here.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

type IconSet = { icons: Record<string, { body: string }>; aliases?: Record<string, { parent: string }> };
const require_ = createRequire(path.join(process.cwd(), "package.json"));
const lucide = require_("@iconify-json/lucide/icons.json") as IconSet;

/** Raycast icon value (without the "-16" suffix) → Lucide icon name, where the names differ. */
const RAYCAST_TO_LUCIDE: Record<string, string> = {
  "arrow-counter-clockwise": "rotate-ccw",
  "arrow-clockwise": "rotate-cw",
  "bank-note": "banknote",
  "check-circle": "circle-check",
  "x-mark-circle": "circle-x",
  "x-mark-circle-filled": "circle-x",
  "x-mark-top-right-square": "square-x",
  "exclamation-mark": "circle-alert",
  "circle-progress": "loader-circle",
  "circle-progress-25": "circle-dashed",
  "circle-progress-50": "circle-dashed",
  "circle-progress-75": "circle-dashed",
  "circle-progress-100": "circle-check",
  "circle-filled": "circle",
  "circle-ellipsis": "circle-ellipsis",
  document: "file-text",
  gear: "settings",
  person: "user",
  "person-circle": "circle-user",
  "add-person": "user-plus",
  "remove-person": "user-minus",
  "person-lines": "contact",
  "lock-unlocked": "lock-open",
  "plus-circle": "circle-plus",
  "minus-circle": "circle-minus",
  "two-arrows-clockwise": "refresh-cw",
  "arrow-clockwise-2": "refresh-cw",
  trash: "trash-2",
  cart: "shopping-cart",
  "magnifying-glass": "search",
  envelope: "mail",
  warning: "triangle-alert",
  "question-mark-circle": "circle-help",
  "question-mark": "circle-help",
  "info-circle": "info",
  bolt: "zap",
  checkmark: "check",
  "check-list": "list-checks",
  "copy-clipboard": "clipboard-copy",
  clipboard: "clipboard",
  multiply: "x",
  "x-mark": "x",
  stop: "square",
  "stop-filled": "square",
  "play-filled": "play",
  house: "house",
  "app-window": "app-window",
  "app-window-list": "layout-list",
  "bar-chart": "chart-column",
  "line-chart": "chart-line",
  "pie-chart": "chart-pie",
  "arrow-up-circle": "circle-arrow-up",
  "arrow-down-circle": "circle-arrow-down",
  "arrow-right-circle": "circle-arrow-right",
  "arrow-ne": "arrow-up-right",
  "chevron-down-small": "chevron-down",
  "chevron-up-small": "chevron-up",
  "chevron-right-small": "chevron-right",
  "chevron-left-small": "chevron-left",
  "new-document": "file-plus",
  "blank-document": "file",
  binoculars: "binoculars",
  stars: "sparkles",
  sparkles: "sparkles",
  dot: "dot",
  shield: "shield",
  pencil: "pencil",
  pin: "pin",
  terminal: "terminal",
  wallet: "wallet",
  tag: "tag",
  hashtag: "hash",
  calendar: "calendar",
  clock: "clock",
  globe: "globe",
  eye: "eye",
  "eye-disabled": "eye-off",
  repeat: "repeat",
  receipt: "receipt",
  coins: "coins",
  "credit-card": "credit-card",
  building: "building",
  box: "box",
  book: "book",
  star: "star",
  key: "key",
  link: "link",
  list: "list",
  plus: "plus",
  minus: "minus",
  filter: "funnel",
  download: "download",
  upload: "upload",
  airplane: "plane",
  hourglass: "hourglass",
  network: "network",
  folder: "folder",
  code: "code",
  brush: "brush",
  bell: "bell",
  message: "message-square",
  phone: "phone",
  lock: "lock",
  logout: "log-out",
  login: "log-in",
  "airplane-filled": "plane",
  alarm: "alarm-clock",
  "at-symbol": "at-sign",
  "bar-code": "barcode",
  bubble: "message-circle",
  "speech-bubble": "message-circle",
  "speech-bubble-active": "message-circle-more",
  "speech-bubble-important": "message-circle-warning",
  "bullet-points": "list",
  "bulls-eye": "target",
  "chevron-up-down": "chevrons-up-down",
  coin: "coins",
  crypto: "bitcoin",
  desktop: "monitor",
  mobile: "smartphone",
  duplicate: "copy",
  finder: "folder-open",
  geopin: "map-pin",
  heartbeat: "activity",
  important: "circle-alert",
  exclamationmark: "circle-alert",
  "light-bulb": "lightbulb",
  lorry: "truck",
  microphone: "mic",
  mug: "coffee",
  "new-folder": "folder-plus",
  "number-list": "list-ordered",
  print: "printer",
  quicklink: "link-2",
  "rotate-clockwise": "rotate-cw",
  "rotate-anti-clockwise": "rotate-ccw",
  "save-document": "save",
  snippets: "file-code",
  stopwatch: "timer",
  switch: "toggle-left",
  tack: "pin",
  temperature: "thermometer",
  "text-input": "text-cursor-input",
  tray: "inbox",
  "two-people": "users",
  window: "app-window",
  "wrench-screwdriver": "wrench",
  "wrist-watch": "watch",
  xmark: "x",
  "eye-slash": "eye-off",
  "text-document": "file-text",
  "xmark-circle": "circle-x",
  "x-mark-circle-half-dash": "circle-x",
  "star-circle": "star",
  "check-rosette": "badge-check",
  rosette: "badge",
  "circle-progress25": "circle-dashed",
  "circle-progress50": "circle-dashed",
  "circle-progress75": "circle-dashed",
  "circle-progress100": "circle-check",
  "plus-circle-filled": "circle-plus",
  "minus-circle-filled": "circle-minus",
  "arrow-up-circle-filled": "circle-arrow-up",
  "arrow-down-circle-filled": "circle-arrow-down",
  "arrow-left-circle-filled": "circle-arrow-left",
  "arrow-right-circle-filled": "circle-arrow-right",
  leaderboard: "trophy",
  "stacked-bars1": "chart-column",
  "stacked-bars2": "chart-column",
  "stacked-bars3": "chart-column",
  "stacked-bars4": "chart-column",
  "wifi-disabled": "wifi-off",
  emoji: "smile",
  "phone-ringing": "phone-call",
  "speaker-on": "volume-2",
  "speaker-off": "volume-x",
  "raycast-logo-neg": "command",
  "raycast-logo-pos": "command",
};

/** Raycast icon value ("important-01-16") → kebab-cased enum key ("exclamation-mark"). */
const RAYCAST_VALUE_TO_NAME: Record<string, string> = (() => {
  const file = path.resolve(process.cwd(), "node_modules/@raycast/api/types/index.d.ts");
  const block = fs.existsSync(file)
    ? fs.readFileSync(file, "utf8").match(/export declare enum Icon \{([\s\S]*?)\n\}/)
    : null;
  if (!block) return {};
  return Object.fromEntries(
    [...block[1].matchAll(/^\s+(\w+) = "([^"]+)"/gm)].map((m) => [
      m[2],
      m[1]
        .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
        .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
        .toLowerCase(),
    ]),
  );
})();

const lucideBody = (name: string): string | undefined => {
  const direct = lucide.icons[name];
  if (direct) return direct.body;
  const alias = lucide.aliases?.[name];
  return alias ? lucide.icons[alias.parent]?.body : undefined;
};

/** Raycast semantic colours as drawn on the dark theme. */
export const RAYCAST_COLORS: Record<string, string> = {
  "raycast-blue": "#56C2FF",
  "raycast-green": "#59D499",
  "raycast-magenta": "#FF5FCA",
  "raycast-orange": "#FF8B3D",
  "raycast-purple": "#C98BFF",
  "raycast-red": "#FF6363",
  "raycast-yellow": "#FFC531",
  "raycast-primary-text": "rgba(255,255,255,0.92)",
  "raycast-secondary-text": "rgba(255,255,255,0.55)",
};

export const resolveColor = (color: unknown): string | undefined => {
  if (!color) return undefined;
  if (typeof color === "string") return RAYCAST_COLORS[color] ?? color;
  if (typeof color === "object" && color && "dark" in color) return resolveColor((color as { dark: unknown }).dark);
  return undefined;
};

export const escapeHtml = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const svg = (body: string, size: number, color: string) =>
  `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" style="color:${color}">${body}</svg>`;

const fileDataUri = (file: string): string | undefined => {
  const candidates = [path.isAbsolute(file) ? file : path.resolve(process.cwd(), "assets", file)];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      const ext = path.extname(c).slice(1).toLowerCase();
      const mime = ext === "svg" ? "image/svg+xml" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : `image/${ext}`;
      return `data:${mime};base64,${fs.readFileSync(c).toString("base64")}`;
    }
  }
  return undefined;
};

/**
 * Renders an `Image.ImageLike` (string, `{ source, tintColor, mask, fallback }`, or `{ value, tooltip }`) as HTML.
 * `defaultColor` is used for untinted Raycast icons.
 */
export const renderIcon = (image: unknown, size = 18, defaultColor = "rgba(255,255,255,0.8)"): string => {
  if (image === undefined || image === null || image === "") return "";
  if (typeof image === "object" && image && "value" in image && !("source" in image)) {
    return renderIcon((image as { value: unknown }).value, size, defaultColor);
  }
  let source: unknown = image;
  let tint: string | undefined;
  let mask: string | undefined;
  let fallback: unknown;
  if (typeof image === "object" && image && "source" in image) {
    const img = image as { source: unknown; tintColor?: unknown; mask?: string; fallback?: unknown };
    source = img.source;
    tint = resolveColor(img.tintColor);
    mask = img.mask;
    fallback = img.fallback;
  }
  if (source && typeof source === "object" && "dark" in source) source = (source as { dark: unknown }).dark;
  if (typeof source !== "string") return renderIcon(fallback, size, defaultColor);
  const color = tint ?? defaultColor;
  const radius = mask === "circle" ? "50%" : mask === "roundedRectangle" ? "22%" : "0";

  const raycast = source.match(/^([a-z0-9-]+)-16$/);
  if (raycast) {
    const name = RAYCAST_VALUE_TO_NAME[source] ?? raycast[1];
    const body =
      lucideBody(RAYCAST_TO_LUCIDE[name] ?? name) ??
      lucideBody(name.replace(/-filled$/, "")) ??
      lucideBody("square-dashed")!;
    return svg(body, size, color);
  }
  if (/^(https?:|data:)/.test(source)) {
    return `<img class="ico" src="${escapeHtml(source)}" width="${size}" height="${size}" style="border-radius:${radius};object-fit:cover">`;
  }
  const file = fileDataUri(source);
  if (file)
    return `<img class="ico" src="${file}" width="${size}" height="${size}" style="border-radius:${radius};object-fit:contain">`;
  if (fallback) return renderIcon(fallback, size, defaultColor);
  // Emoji or plain text.
  return `<span class="ico ico-text" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.85)}px">${escapeHtml(source)}</span>`;
};

export const lucideSvg = (name: string, size: number, color: string) => svg(lucideBody(name) ?? "", size, color);
