import { DEFAULT_SETTINGS, ExecutionResult, TransformSettings } from "../../types";

export type ColorTarget = "hex6" | "hex8" | "hex3" | "hex4" | "rgb" | "rgba" | "hsl" | "hsla";

export interface ColorBackgroundContrast {
  background: string;
  compositedHex: string;
  contrastRatio: number;
  wcagAA: boolean;
  wcagAAA: boolean;
}

export interface ColorPreviewDescription {
  token: string;
  hex6: string;
  hex8: string;
  rgba: string;
  hsla: string;
  alpha: number;
  hasAlpha: boolean;
  onLight: ColorBackgroundContrast;
  onDark: ColorBackgroundContrast;
  summary: string;
}

interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseRgbChannel(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.endsWith("%")) {
    const pct = Number(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? clamp((pct / 100) * 255, 0, 255) : null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? clamp(num, 0, 255) : null;
}

function parseAlpha(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.endsWith("%")) {
    const pct = Number(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? clamp(pct / 100, 0, 1) : null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? clamp(num, 0, 1) : null;
}

function parseHueDegrees(raw: string): number | null {
  const match = /^([+-]?\d*\.?\d+)(deg|rad|grad|turn)?$/i.exec(raw.trim());
  if (!match) {
    return null;
  }
  const value = Number(match[1]);
  if (!Number.isFinite(value)) {
    return null;
  }
  const unit = (match[2] ?? "deg").toLowerCase();
  let degrees: number;
  switch (unit) {
    case "rad":
      degrees = (value * 180) / Math.PI;
      break;
    case "grad":
      degrees = value * 0.9;
      break;
    case "turn":
      degrees = value * 360;
      break;
    default:
      degrees = value;
      break;
  }
  return ((degrees % 360) + 360) % 360;
}

function parsePercent01(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed.endsWith("%")) {
    return null;
  }
  const pct = Number(trimmed.slice(0, -1));
  return Number.isFinite(pct) ? clamp(pct / 100, 0, 1) : null;
}

function hslToRgba(h: number, s: number, l: number, a: number): RgbaColor {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hPrime = h / 60;
  const x = c * (1 - Math.abs((hPrime % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hPrime >= 0 && hPrime < 1) {
    [r1, g1, b1] = [c, x, 0];
  } else if (hPrime >= 1 && hPrime < 2) {
    [r1, g1, b1] = [x, c, 0];
  } else if (hPrime >= 2 && hPrime < 3) {
    [r1, g1, b1] = [0, c, x];
  } else if (hPrime >= 3 && hPrime < 4) {
    [r1, g1, b1] = [0, x, c];
  } else if (hPrime >= 4 && hPrime < 5) {
    [r1, g1, b1] = [x, 0, c];
  } else {
    [r1, g1, b1] = [c, 0, x];
  }
  const m = l - c / 2;
  return {
    r: (r1 + m) * 255,
    g: (g1 + m) * 255,
    b: (b1 + m) * 255,
    a,
  };
}

function rgbaToHsl(color: RgbaColor): { h: number; s: number; l: number; a: number } {
  const r = clamp(Math.round(color.r), 0, 255) / 255;
  const g = clamp(Math.round(color.g), 0, 255) / 255;
  const b = clamp(Math.round(color.b), 0, 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / delta + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / delta + 2) * 60;
        break;
      case b:
        h = ((r - g) / delta + 4) * 60;
        break;
    }
  }
  return { h, s: s * 100, l: l * 100, a: color.a };
}

function splitFuncArgs(body: string): { parts: string[]; alpha?: string } | null {
  const trimmed = body.trim();
  if (trimmed.includes(",")) {
    const commaParts = trimmed.split(",").map((s) => s.trim());
    if (commaParts.length === 3) {
      return { parts: commaParts };
    }
    if (commaParts.length === 4) {
      return { parts: commaParts.slice(0, 3), alpha: commaParts[3] };
    }
    return null;
  }

  const slashSplit = trimmed.split("/");
  if (slashSplit.length > 2) {
    return null;
  }
  const channels = slashSplit[0].trim().split(/\s+/).filter(Boolean);
  if (channels.length !== 3) {
    return null;
  }
  const alpha = slashSplit.length === 2 ? slashSplit[1].trim() : undefined;
  if (slashSplit.length === 2 && !alpha) {
    return null;
  }
  return { parts: channels, alpha };
}

function parseColorToken(token: string): RgbaColor | null {
  if (token.startsWith("#")) {
    const hex = token.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
    return null;
  }

  const fnMatch = /^(rgba?|hsla?)\(([^)]+)\)$/i.exec(token);
  if (!fnMatch) {
    return null;
  }
  const fnName = fnMatch[1].toLowerCase();
  const parsedArgs = splitFuncArgs(fnMatch[2]);
  if (!parsedArgs) {
    return null;
  }

  const a = parsedArgs.alpha === undefined ? 1 : parseAlpha(parsedArgs.alpha);
  if (a === null) {
    return null;
  }

  if (fnName === "rgb" || fnName === "rgba") {
    const r = parseRgbChannel(parsedArgs.parts[0]);
    const g = parseRgbChannel(parsedArgs.parts[1]);
    const b = parseRgbChannel(parsedArgs.parts[2]);
    if (r === null || g === null || b === null) {
      return null;
    }
    return { r, g, b, a };
  }

  const h = parseHueDegrees(parsedArgs.parts[0]);
  const s = parsePercent01(parsedArgs.parts[1]);
  const l = parsePercent01(parsedArgs.parts[2]);
  if (h === null || s === null || l === null) {
    return null;
  }
  return hslToRgba(h, s, l, a);
}

function toHexByte(value: number, uppercase: boolean): string {
  const hex = clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0");
  return uppercase ? hex.toUpperCase() : hex;
}

function toHexNibble(value: number, uppercase: boolean): string {
  const nibble = clamp(Math.round(clamp(Math.round(value), 0, 255) / 17), 0, 15).toString(16);
  return uppercase ? nibble.toUpperCase() : nibble;
}

function formatAlphaNumber(alpha: number): string {
  const rounded = Math.round(clamp(alpha, 0, 1) * 1000) / 1000;
  return rounded.toString();
}

function formatColorToken(color: RgbaColor, target: ColorTarget, settings: TransformSettings): string {
  const upper = settings.insertUppercaseHexNumbers;
  const r = clamp(Math.round(color.r), 0, 255);
  const g = clamp(Math.round(color.g), 0, 255);
  const b = clamp(Math.round(color.b), 0, 255);
  const aByte = clamp(Math.round(color.a * 255), 0, 255);

  switch (target) {
    case "hex6":
      return `#${toHexByte(r, upper)}${toHexByte(g, upper)}${toHexByte(b, upper)}`;
    case "hex8":
      return `#${toHexByte(r, upper)}${toHexByte(g, upper)}${toHexByte(b, upper)}${toHexByte(aByte, upper)}`;
    case "hex3":
      return `#${toHexNibble(r, upper)}${toHexNibble(g, upper)}${toHexNibble(b, upper)}`;
    case "hex4":
      return `#${toHexNibble(r, upper)}${toHexNibble(g, upper)}${toHexNibble(b, upper)}${toHexNibble(aByte, upper)}`;
    case "rgb":
      return `rgb(${r}, ${g}, ${b})`;
    case "rgba":
      return `rgba(${r}, ${g}, ${b}, ${formatAlphaNumber(color.a)})`;
    case "hsl": {
      const hsl = rgbaToHsl(color);
      return `hsl(${Math.round(hsl.h)}, ${Math.round(hsl.s)}%, ${Math.round(hsl.l)}%)`;
    }
    case "hsla": {
      const hsl = rgbaToHsl(color);
      return `hsla(${Math.round(hsl.h)}, ${Math.round(hsl.s)}%, ${Math.round(hsl.l)}%, ${formatAlphaNumber(hsl.a)})`;
    }
  }
}

const COLOR_TOKEN_REGEX =
  /(?<![\w#])#[0-9a-f]{8}(?![0-9a-f\w])|(?<![\w#])#[0-9a-f]{6}(?![0-9a-f\w])|(?<![\w#])#[0-9a-f]{4}(?![0-9a-f\w])|(?<![\w#])#[0-9a-f]{3}(?![0-9a-f\w])|\b(?:rgba?|hsla?)\([^)]+\)/gi;

function srgbChannelToLinear(channel: number): number {
  const s = clamp(channel, 0, 255) / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(rgb: { r: number; g: number; b: number }): number {
  return (
    0.2126 * srgbChannelToLinear(rgb.r) + 0.7152 * srgbChannelToLinear(rgb.g) + 0.0722 * srgbChannelToLinear(rgb.b)
  );
}

function contrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

function compositeOver(fg: RgbaColor, bg: { r: number; g: number; b: number }): { r: number; g: number; b: number } {
  const a = clamp(fg.a, 0, 1);
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  };
}

function formatHex6(rgb: { r: number; g: number; b: number }, upper = false): string {
  return `#${toHexByte(rgb.r, upper)}${toHexByte(rgb.g, upper)}${toHexByte(rgb.b, upper)}`;
}

function computeBackgroundContrast(
  fg: RgbaColor,
  bg: { r: number; g: number; b: number },
  bgHex: string,
): ColorBackgroundContrast {
  const composited = compositeOver(fg, bg);
  const ratio = contrastRatio(relativeLuminance(composited), relativeLuminance(bg));
  return {
    background: bgHex,
    compositedHex: formatHex6(composited, false),
    contrastRatio: ratio,
    wcagAA: ratio >= 4.5,
    wcagAAA: ratio >= 7,
  };
}

export function describeColorOnBackgrounds(input: string): ColorPreviewDescription | null {
  const regex = new RegExp(COLOR_TOKEN_REGEX.source, COLOR_TOKEN_REGEX.flags);
  const match = regex.exec(input);
  if (!match) {
    return null;
  }
  const token = match[0];
  const parsed = parseColorToken(token);
  if (!parsed) {
    return null;
  }

  const alpha = Math.round(clamp(parsed.a, 0, 1) * 1000) / 1000;
  const hasAlpha = alpha < 1;
  const onLight = computeBackgroundContrast(parsed, { r: 255, g: 255, b: 255 }, "#ffffff");
  const onDark = computeBackgroundContrast(parsed, { r: 0, g: 0, b: 0 }, "#000000");

  const hex6 = formatColorToken(parsed, "hex6", DEFAULT_SETTINGS);
  const hex8 = formatColorToken(parsed, "hex8", DEFAULT_SETTINGS);
  const rgba = formatColorToken(parsed, "rgba", DEFAULT_SETTINGS);
  const hsla = formatColorToken(parsed, "hsla", DEFAULT_SETTINGS);

  const summary = `Alpha: ${alpha} | Light (#ffffff): ${onLight.contrastRatio}:1 (${onLight.compositedHex}) | Dark (#000000): ${onDark.contrastRatio}:1 (${onDark.compositedHex})`;

  return {
    token,
    hex6,
    hex8,
    rgba,
    hsla,
    alpha,
    hasAlpha,
    onLight,
    onDark,
    summary,
  };
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function buildSwatchSvg(desc: ColorPreviewDescription, background: string, label: string): string {
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="64" viewBox="0 0 160 64">`,
    `<rect width="160" height="64" rx="8" fill="${background}"/>`,
    `<rect x="12" y="12" width="136" height="40" rx="6" fill="${desc.hex6}" fill-opacity="${desc.alpha}"/>`,
    `<text x="80" y="57" text-anchor="middle" font-family="Menlo, monospace" font-size="10" fill="${background === "#ffffff" ? "#111827" : "#f9fafb"}">${escapeXml(label)}</text>`,
    `</svg>`,
  ].join("");
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

export function buildColorPreviewMarkdown(input: string): string {
  const desc = describeColorOnBackgrounds(input);
  if (!desc) {
    return "";
  }
  const lightUri = buildSwatchSvg(desc, "#ffffff", `${desc.onLight.compositedHex} · ${desc.onLight.contrastRatio}:1`);
  const darkUri = buildSwatchSvg(desc, "#000000", `${desc.onDark.compositedHex} · ${desc.onDark.contrastRatio}:1`);
  return [
    `**Color Swatch (${desc.token})** — alpha ${desc.alpha}`,
    "| On light (#ffffff) | On dark (#000000) |",
    "| --- | --- |",
    `| ![Swatch on light](${lightUri}) | ![Swatch on dark](${darkUri}) |`,
  ].join("\n");
}

const OPAQUE_ONLY_TARGETS = new Set<ColorTarget>(["hex6", "hex3", "rgb", "hsl"]);

export function convertColor(input: string, target: ColorTarget, settings: TransformSettings): ExecutionResult {
  let matchedCount = 0;
  let firstToken: string | null = null;
  let droppedAlpha = false;

  const output = input.replace(COLOR_TOKEN_REGEX, (token) => {
    const parsed = parseColorToken(token);
    if (!parsed) {
      return token;
    }
    if (firstToken === null) {
      firstToken = token;
    }
    if (parsed.a < 1 && OPAQUE_ONLY_TARGETS.has(target)) {
      droppedAlpha = true;
    }
    matchedCount++;
    return formatColorToken(parsed, target, settings);
  });

  if (input.trim().length > 0 && matchedCount === 0) {
    return { output, warning: "No supported color values found." };
  }

  const preview = firstToken ? describeColorOnBackgrounds(firstToken) : null;
  const warning = droppedAlpha
    ? `Target format "${target}" drops alpha; use hex8, hex4, rgba, or hsla to preserve transparency.`
    : undefined;

  return {
    output,
    message: preview ? preview.summary : undefined,
    warning,
  };
}
