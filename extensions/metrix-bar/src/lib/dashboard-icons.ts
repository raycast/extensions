import { Buffer } from "node:buffer";

import type { Image } from "@raycast/api";
import { chunk, groupBy, uniq } from "es-toolkit";
import { z } from "zod";

const ICONIFY_BATCH_SIZE = 50;
const ICONIFY_TIMEOUT_MS = 5_000;
const INLINE_SVG_SIZE = "64";
// Scale inline SVGs inside Raycast's 20pt list icon slot (~15.6pt) so their visual weight matches native 16pt icons.
const INLINE_SVG_SCALE = 0.78;

// Match the legacy symbol aliases used by Metrix.Bar's native dashboard list.
const symbolAliases: Record<string, string> = {
  star: "star-line",
  "chart.bar": "bar-chart-2-line",
  "chart.bar.xaxis": "bar-chart-box-line",
  "chart.line.uptrend.xyaxis": "line-chart-line",
  "bitcoinsign.circle": "bit-coin-line",
  "cloud.sun": "sun-cloudy-line",
  curlybraces: "braces-line",
  link: "link",
  network: "global-line",
  terminal: "terminal-box-line",
  "wallet.pass": "wallet-3-line",
};

const optionalFiniteNumber = z.number().optional().catch(undefined);
const optionalString = z.string().optional().catch(undefined);

const iconifyIconSchema = z.object({
  body: optionalString,
  width: optionalFiniteNumber,
  height: optionalFiniteNumber,
  left: optionalFiniteNumber,
  top: optionalFiniteNumber,
});

const iconifyAliasSchema = z.object({
  parent: optionalString,
  width: optionalFiniteNumber,
  height: optionalFiniteNumber,
  left: optionalFiniteNumber,
  top: optionalFiniteNumber,
});

const iconifySetSchema = z.object({
  width: optionalFiniteNumber,
  height: optionalFiniteNumber,
  left: optionalFiniteNumber,
  top: optionalFiniteNumber,
  icons: z.record(z.string(), iconifyIconSchema).optional().catch(undefined),
  aliases: z.record(z.string(), iconifyAliasSchema).optional().catch(undefined),
});

type IconifySetResponse = z.infer<typeof iconifySetSchema>;

function formatSvgNumber(value: number): string {
  return String(Number(value.toFixed(3)));
}

function parseViewBox(rawAttrs: string): [number, number, number, number] | undefined {
  const viewBoxMatch = /\bviewBox\s*=\s*(["'])([^"']+)\1/iu.exec(rawAttrs);
  if (viewBoxMatch) {
    const parts = viewBoxMatch[2]
      .trim()
      .split(/[\s,]+/u)
      .map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      return [parts[0], parts[1], parts[2], parts[3]];
    }
    return undefined;
  }

  const widthMatch = /\bwidth\s*=\s*(["'])(\d+(?:\.\d+)?)(?:px)?\1/iu.exec(rawAttrs);
  const heightMatch = /\bheight\s*=\s*(["'])(\d+(?:\.\d+)?)(?:px)?\1/iu.exec(rawAttrs);
  if (widthMatch && heightMatch) {
    const width = Number(widthMatch[2]);
    const height = Number(heightMatch[2]);
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return [0, 0, width, height];
    }
  }
  return undefined;
}

// Pad viewBox so full-bleed Iconify and custom SVGs match the breathing room of Raycast's native 16pt row icons.
function normalizeInlineSvg(svg: string): string {
  return svg.replace(/<svg\b([^>]*)>/iu, (match, rawAttrs: string) => {
    const box = parseViewBox(rawAttrs);
    if (!box) return match;
    const [left, top, width, height] = box;
    const paddedWidth = width / INLINE_SVG_SCALE;
    const paddedHeight = height / INLINE_SVG_SCALE;
    const paddedLeft = left - (paddedWidth - width) / 2;
    const paddedTop = top - (paddedHeight - height) / 2;
    const paddedViewBox = [paddedLeft, paddedTop, paddedWidth, paddedHeight].map(formatSvgNumber).join(" ");

    const cleaned = rawAttrs
      .replace(/\s+\bviewBox\s*=\s*(["'])[^"']*\1/giu, "")
      .replace(/\s+\bwidth\s*=\s*(["'])[^"']*\1/giu, "")
      .replace(/\s+\bheight\s*=\s*(["'])[^"']*\1/giu, "");
    return `<svg${cleaned} width="${INLINE_SVG_SIZE}" height="${INLINE_SVG_SIZE}" viewBox="${paddedViewBox}">`;
  });
}

function svgToImageSource(svg: string, original?: string): Image.Source | undefined {
  if (!svg.includes("<svg")) return undefined;
  const normalized = normalizeInlineSvg(svg);
  if (!normalized.includes("currentColor")) {
    return original && normalized === svg ? original : `data:image/svg+xml,${encodeURIComponent(normalized)}`;
  }
  const source = (color: string) =>
    `data:image/svg+xml,${encodeURIComponent(normalized.replaceAll("currentColor", color))}`;
  return { light: source("#222326"), dark: source("#ffffff") };
}

export function resolveIconifyName(value?: string): string | undefined {
  const icon = value?.trim();
  if (!icon || /^(https?:\/\/|data:image\/)/u.test(icon)) return undefined;

  const alias = symbolAliases[icon];
  const name = alias
    ? `ri:${alias}`
    : /^[a-z0-9-]+-(line|fill)$/u.test(icon)
      ? `ri:${icon}`
      : icon.replace(/^iconify:/u, "");
  return /^[a-z0-9-]+:[a-z0-9-]+$/u.test(name) ? name : undefined;
}

export function dashboardIconSource(
  value?: string,
  inlineIcons?: Readonly<Record<string, string>>,
): Image.Source | undefined {
  const icon = value?.trim();
  if (!icon) return undefined;

  if (icon.startsWith("data:image/svg+xml")) {
    const comma = icon.indexOf(",");
    if (comma === -1) return undefined;
    try {
      const payload = icon.slice(comma + 1);
      const svg = icon.slice(0, comma).endsWith(";base64")
        ? Buffer.from(payload, "base64").toString("utf8")
        : decodeURIComponent(payload);
      return svgToImageSource(svg, icon);
    } catch {
      return undefined;
    }
  }

  if (/^(https?:\/\/|data:image\/)/u.test(icon)) return icon;

  const name = resolveIconifyName(icon);
  if (!name) return undefined;

  const cachedSvg = inlineIcons?.[name];
  if (cachedSvg) {
    const inline = svgToImageSource(cachedSvg);
    if (inline) return inline;
  }

  const url = `https://api.iconify.design/${name.replace(":", "/")}.svg`;
  return { light: `${url}?color=%23222326`, dark: `${url}?color=%23ffffff` };
}

function buildIconifySvg(set: IconifySetResponse, iconName: string): string | undefined {
  const alias = set.aliases?.[iconName];
  const entry = set.icons?.[iconName] ?? (alias?.parent ? set.icons?.[alias.parent] : undefined);
  if (!entry?.body || /<script\b/iu.test(entry.body)) return undefined;

  const left = alias?.left ?? entry.left ?? set.left ?? 0;
  const top = alias?.top ?? entry.top ?? set.top ?? 0;
  const width = alias?.width ?? entry.width ?? set.width ?? 16;
  const height = alias?.height ?? entry.height ?? set.height ?? 16;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${INLINE_SVG_SIZE}" height="${INLINE_SVG_SIZE}" viewBox="${left} ${top} ${width} ${height}">${entry.body}</svg>`;
}

export async function fetchIconifySVGs(
  names: readonly string[],
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  const valid = uniq(names.filter((raw) => /^[a-z0-9-]+:[a-z0-9-]+$/u.test(raw)));
  const grouped = groupBy(valid, (name) => name.slice(0, name.indexOf(":")));

  const requests = Object.entries(grouped).flatMap(([prefix, fullNames]) => {
    const iconNames = fullNames.map((name) => name.slice(prefix.length + 1));
    return chunk(iconNames, ICONIFY_BATCH_SIZE).map((batch) => fetchIconifyBatch(prefix, batch, signal));
  });

  const batches = await Promise.all(requests);
  return Object.fromEntries(batches.flat());
}

async function fetchIconifyBatch(
  prefix: string,
  iconNames: readonly string[],
  signal?: AbortSignal,
): Promise<Array<[string, string]>> {
  if (signal?.aborted) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ICONIFY_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener("abort", onExternalAbort);

  try {
    const url = `https://api.iconify.design/${prefix}.json?icons=${iconNames.join(",")}`;
    const response = await fetch(url, { signal: controller.signal });
    if (response.status !== 200) return [];
    const parsed = iconifySetSchema.safeParse(await response.json());
    if (!parsed.success) return [];

    const results: Array<[string, string]> = [];
    for (const iconName of iconNames) {
      const svg = buildIconifySvg(parsed.data, iconName);
      if (svg) results.push([`${prefix}:${iconName}`, svg]);
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onExternalAbort);
  }
}
