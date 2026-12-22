import type { Axis, Category, Family, StyleKey } from "../../types/catalog";
import { isItalic, weightOf } from "../styles";

/** Thrown when a source responds but its body is not the shape we read. Named so the UI can say so. */
export class CatalogShapeError extends Error {
  constructor(detail: string) {
    super(`The Google Fonts catalog changed shape: ${detail}`);
    this.name = "CatalogShapeError";
  }
}

const CATEGORIES: Record<string, Category> = {
  "sans serif": "Sans Serif",
  "sans-serif": "Sans Serif",
  serif: "Serif",
  display: "Display",
  handwriting: "Handwriting",
  monospace: "Monospace",
};

function toCategory(value: unknown, family: string): Category {
  const category = typeof value === "string" ? CATEGORIES[value.toLowerCase()] : undefined;
  if (!category) throw new CatalogShapeError(`unknown category ${JSON.stringify(value)} on ${family}`);
  return category;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const num = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** `"400"`, `"400i"` sort by weight, upright before italic. */
export function compareStyles(a: StyleKey, b: StyleKey): number {
  return weightOf(a) - weightOf(b) || Number(isItalic(a)) - Number(isItalic(b));
}

/**
 * Parse `https://fonts.google.com/metadata/fonts`: the JSON the site itself loads, behind a `)]}'` guard.
 */
export function normalizeMetadata(text: string): Family[] {
  const start = text.indexOf("{");
  let body: unknown;
  try {
    body = JSON.parse(start >= 0 ? text.slice(start) : text);
  } catch {
    throw new CatalogShapeError("response was not JSON");
  }
  if (!isRecord(body) || !Array.isArray(body.familyMetadataList) || body.familyMetadataList.length === 0) {
    throw new CatalogShapeError("no families in familyMetadataList");
  }

  return body.familyMetadataList.map((raw: unknown): Family => {
    if (!isRecord(raw) || typeof raw.family !== "string" || !isRecord(raw.fonts)) {
      throw new CatalogShapeError("a family entry is missing its name or fonts");
    }
    const family = raw.family;
    const axes: Axis[] = (Array.isArray(raw.axes) ? raw.axes : []).filter(isRecord).map((a) => ({
      tag: String(a.tag),
      min: num(a.min, 0),
      max: num(a.max, 0),
      defaultValue: num(a.defaultValue, num(a.min, 0)),
    }));
    return {
      family,
      category: toCategory(raw.category, family),
      designers: strings(raw.designers),
      styles: Object.keys(raw.fonts).sort(compareStyles),
      axes,
      subsets: strings(raw.subsets).filter((s) => s !== "menu"),
      popularity: num(raw.popularity, Number.MAX_SAFE_INTEGER),
      trending: num(raw.trending, Number.MAX_SAFE_INTEGER),
      dateAdded: typeof raw.dateAdded === "string" ? raw.dateAdded : "",
      lastModified: typeof raw.lastModified === "string" ? raw.lastModified : "",
      colorCapabilities: strings(raw.colorCapabilities),
      isNoto: raw.isNoto === true,
      tags: {},
    };
  });
}

/**
 * Parse `google/fonts` `tags/all/families.csv`: `Family,axis-location,/Group/Tag,score`, no header.
 * A family has one row per tag per axis location; keep the highest score.
 */
export function parseTagsCsv(text: string): Map<string, Record<string, number>> {
  const byFamily = new Map<string, Record<string, number>>();
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    // The axis-location column is quoted and contains commas; family, tag, and score never do.
    const first = line.indexOf(",");
    const last = line.lastIndexOf(",");
    const prev = line.lastIndexOf(",", last - 1);
    if (first < 0 || last <= first || prev < first) continue;
    const family = line.slice(0, first);
    const tag = line.slice(prev + 1, last);
    const score = Number(line.slice(last + 1));
    if (!family || !tag.startsWith("/") || !Number.isFinite(score)) continue;
    const tags = byFamily.get(family) ?? {};
    tags[tag] = Math.max(tags[tag] ?? 0, score);
    byFamily.set(family, tags);
  }
  return byFamily;
}

export function applyTags(families: Family[], tags: Map<string, Record<string, number>>): Family[] {
  return families.map((f) => ({ ...f, tags: tags.get(f.family) ?? {} }));
}

/** `"regular"` → `"400"`, `"italic"` → `"400i"`, `"700italic"` → `"700i"`. */
function variantToStyle(variant: string): StyleKey {
  if (variant === "regular") return "400";
  if (variant === "italic") return "400i";
  return variant.replace("italic", "i");
}

/**
 * Parse the official Developer API (`webfonts/v1/webfonts?sort=popularity&capability=VF&capability=FAMILY_TAGS`).
 * It has no designers, dates added, or popularity numbers, so list order stands in for rank.
 */
export function normalizeDeveloperApi(body: unknown): Family[] {
  if (!isRecord(body) || !Array.isArray(body.items) || body.items.length === 0) {
    throw new CatalogShapeError("no items in Developer API response");
  }
  return body.items.map((raw: unknown, index): Family => {
    if (!isRecord(raw) || typeof raw.family !== "string") throw new CatalogShapeError("an item is missing its family");
    const family = raw.family;
    const tags: Record<string, number> = {};
    for (const t of Array.isArray(raw.tags) ? raw.tags.filter(isRecord) : []) {
      if (typeof t.name === "string") tags[t.name] = num(t.weight, 0);
    }
    return {
      family,
      category: toCategory(raw.category, family),
      designers: [],
      styles: strings(raw.variants).map(variantToStyle).sort(compareStyles),
      axes: (Array.isArray(raw.axes) ? raw.axes : []).filter(isRecord).map((a) => ({
        tag: String(a.tag),
        min: num(a.start, 0),
        max: num(a.end, 0),
        defaultValue: num(a.start, 0),
      })),
      subsets: strings(raw.subsets).filter((s) => s !== "menu"),
      popularity: index + 1,
      trending: index + 1,
      dateAdded: "",
      lastModified: typeof raw.lastModified === "string" ? raw.lastModified : "",
      colorCapabilities: strings(raw.colorCapabilities),
      isNoto: family.startsWith("Noto "),
      tags,
    };
  });
}
