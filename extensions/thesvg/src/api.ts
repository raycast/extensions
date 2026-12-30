import { Cache, getPreferenceValues } from "@raycast/api";

const BASE_URL = "https://thesvg.org";

export interface IconEntry {
  slug: string;
  title: string;
  aliases: string[];
  categories: string[];
  hex: string;
  url: string | null;
  variants: string[];
}

export interface IconDetail {
  slug: string;
  title: string;
  aliases: string[];
  categories: string[];
  hex: string;
  url: string | null;
  variants: Record<string, { url: string; svg: string }>;
  cdn: {
    jsdelivr: string;
    direct: string;
  };
}

interface RegistryResponse {
  total: number;
  icons: IconEntry[];
}

export interface SearchResult {
  total: number;
  icons: IconEntry[];
}

export interface Category {
  name: string;
  count: number;
}

let cachedRegistry: RegistryResponse | null = null;
let registryPromise: Promise<RegistryResponse> | null = null;

// Variant keys are camelCase (wordmarkDark) but files are usually kebab-case and a few
// default variants live in color.svg, so URLs must come from this slug to path map.
const pathCache = new Cache();
const PATHS_KEY = "variant-paths-v1";
const variantPaths = new Map<string, Record<string, string>>(readCachedPaths());

// Cached search results come back before the registry reloads, so the real paths
// are kept between runs and never fall back to guessed file names.
function readCachedPaths(): [string, Record<string, string>][] {
  try {
    const raw = pathCache.get(PATHS_KEY);
    return raw
      ? (Object.entries(JSON.parse(raw)) as [string, Record<string, string>][])
      : [];
  } catch {
    return [];
  }
}

interface FullIcon extends Omit<IconEntry, "variants"> {
  variants: Record<string, string>;
}

async function fetchRegistry(): Promise<RegistryResponse> {
  if (cachedRegistry) return cachedRegistry;
  if (!registryPromise) {
    registryPromise = fetch(`${BASE_URL}/api/icons-full.json`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`API error: ${res.status}`);
        const rows = (await res.json()) as FullIcon[];
        const icons: IconEntry[] = rows.map((row) => {
          variantPaths.set(row.slug, row.variants);
          return {
            slug: row.slug,
            title: row.title,
            aliases: row.aliases,
            categories: row.categories,
            hex: row.hex,
            url: row.url,
            variants: Object.keys(row.variants),
          };
        });
        pathCache.set(
          PATHS_KEY,
          JSON.stringify(Object.fromEntries(variantPaths)),
        );
        const data: RegistryResponse = { total: icons.length, icons };
        cachedRegistry = data;
        return data;
      })
      .catch((err) => {
        registryPromise = null;
        throw err;
      });
  }
  return registryPromise;
}

export async function searchIcons(
  query?: string,
  category?: string,
  limit = 50,
): Promise<SearchResult> {
  const data = await fetchRegistry();
  // Flags have their own command, so brand search skips them unless asked for by category.
  const wantsFlags = category?.toLowerCase() === "flags";
  let filtered = wantsFlags
    ? data.icons
    : data.icons.filter((icon) => !icon.categories.includes("Flags"));

  if (query) {
    const q = query.toLowerCase();
    filtered = filtered.filter(
      (icon) =>
        icon.title.toLowerCase().includes(q) ||
        icon.slug.toLowerCase().includes(q) ||
        icon.aliases.some((a) => a.toLowerCase().includes(q)) ||
        icon.categories.some((c) => c.toLowerCase().includes(q)),
    );
  }

  if (category && category !== "all") {
    const cat = category.toLowerCase();
    filtered = filtered.filter((icon) =>
      icon.categories.some((c) => c.toLowerCase() === cat),
    );
  }

  return {
    total: data.total,
    icons: filtered.slice(0, limit),
  };
}

export async function fetchSvg(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) return "";
  return res.text();
}

// Flags rank exact alias hits (ISO codes, emoji) before substring matches.
export async function searchFlags(
  query?: string,
  limit = 300,
): Promise<IconEntry[]> {
  const data = await fetchRegistry();
  const flags = data.icons.filter((i) => i.categories.includes("Flags"));
  const q = query?.trim().toLowerCase();
  if (!q) return flags.slice(0, limit);

  const exact: IconEntry[] = [];
  const partial: IconEntry[] = [];
  for (const icon of flags) {
    const names = [icon.title, icon.slug, ...icon.aliases].map((n) =>
      n.toLowerCase(),
    );
    if (names.some((n) => n === q)) exact.push(icon);
    else if (names.some((n) => n.includes(q))) partial.push(icon);
  }
  return [...exact, ...partial].slice(0, limit);
}

export async function getIcon(slug: string): Promise<IconDetail> {
  const data = await fetchRegistry();
  const entry = data.icons.find((i) => i.slug === slug);
  if (!entry) throw new Error(`Icon not found: ${slug}`);

  // Fetch SVG content for all variants in parallel
  const variantEntries = await Promise.all(
    entry.variants.map(async (v) => {
      const url = getIconUrl(slug, v);
      const svg = await fetchSvg(url);
      return [v, { url, svg }] as const;
    }),
  );

  return {
    slug: entry.slug,
    title: entry.title,
    aliases: entry.aliases,
    categories: entry.categories,
    hex: entry.hex,
    url: entry.url,
    variants: Object.fromEntries(variantEntries),
    cdn: {
      jsdelivr: getCdnUrl(slug),
      direct: getIconUrl(slug),
    },
  };
}

export async function getCategories(): Promise<Category[]> {
  const res = await fetch(`${BASE_URL}/api/categories.json`);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = (await res.json()) as { categories: Category[] };
  return data.categories;
}

function variantPath(slug: string, variant: string): string {
  return variantPaths.get(slug)?.[variant] ?? `/icons/${slug}/${variant}.svg`;
}

export function getIconUrl(slug: string, variant = "default"): string {
  return `${BASE_URL}${variantPath(slug, variant)}`;
}

export function getIconPageUrl(slug: string): string {
  return `${BASE_URL}/icon/${slug}`;
}

export function getCdnUrl(slug: string, variant = "default"): string {
  return `https://cdn.jsdelivr.net/gh/glincker/thesvg@main/public${variantPath(slug, variant)}`;
}

// --- Copy format helpers ---

function toPascalCase(str: string): string {
  const pascal = str
    .replace(/[^a-zA-Z0-9]+(.)/g, (_, c: string) => c.toUpperCase())
    .replace(/^(.)/, (_, c: string) => c.toUpperCase());
  return /^\d/.test(pascal) ? `_${pascal}` : pascal;
}

function svgToJsxAttrs(svg: string): string {
  return (
    svg
      .replace(/\bclass="/g, 'className="')
      .replace(/\bxmlns="[^"]*"/g, "")
      // Replace only hyphenated attribute names (immediately before `=`),
      // leaving attribute values (e.g. font-family="sans-serif") intact.
      .replace(/\b([a-z]+(?:-[a-z]+)+)(?=\s*=)/g, (match) =>
        match.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()),
      )
  );
}

export function toJsx(svg: string, componentName: string): string {
  const name = toPascalCase(componentName);
  const jsxSvg = svgToJsxAttrs(svg);
  return `export function ${name}Icon(props) {\n  return (\n    ${jsxSvg.replace(/<svg/, "<svg {...props}")}\n  );\n}`;
}

export function toHtmlImgUrl(url: string, title: string): string {
  return `<img src="${url}" alt="${title}" width="24" height="24" />`;
}

export function toHtmlImg(slug: string, title: string): string {
  return toHtmlImgUrl(getIconUrl(slug), title);
}

export function toCssBackground(svg: string): string {
  return `background-image: url("${toDataUri(svg)}");`;
}

export function getSaveFolder(): string | undefined {
  const folder = getPreferenceValues<Preferences>().saveFolder;
  return folder && folder.length > 0 ? folder : undefined;
}

export function toDataUri(svg: string): string {
  const encoded = encodeURIComponent(svg)
    .replace(/'/g, "%27")
    .replace(/"/g, "%22");
  return `data:image/svg+xml,${encoded}`;
}

// --- UI icons ---

export interface UiIconEntry {
  slug: string;
  title: string;
  category: string;
  tags: string[];
  set: string;
}

export interface UiManifest {
  looks: string[];
  icons: UiIconEntry[];
}

let cachedUi: UiManifest | null = null;
let uiPromise: Promise<UiManifest> | null = null;

export async function fetchUiManifest(): Promise<UiManifest> {
  if (cachedUi) return cachedUi;
  if (!uiPromise) {
    uiPromise = fetch(`${BASE_URL}/api/ui-icons.json`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`API error: ${res.status}`);
        const data = (await res.json()) as UiManifest;
        cachedUi = data;
        return data;
      })
      .catch((err) => {
        uiPromise = null;
        throw err;
      });
  }
  return uiPromise;
}

export async function searchUiIcons(
  query: string | undefined,
  limit = 120,
): Promise<UiIconEntry[]> {
  const data = await fetchUiManifest();
  const q = query?.trim().toLowerCase();
  if (!q) {
    // Browsing shows the core launch set; everything else is one search away.
    return data.icons
      .filter((i) => i.set === UI_BROWSE_SET)
      .sort((a, b) => a.title.localeCompare(b.title))
      .slice(0, UI_BROWSE_COUNT);
  }
  // Lower rank is better: title prefix, title word, slug, category, then tags.
  const rank = (i: UiIconEntry): number => {
    const title = i.title.toLowerCase();
    if (title.startsWith(q)) return 0;
    if (title.split(/\s+/).some((w) => w.startsWith(q))) return 1;
    if (title.includes(q) || i.slug.includes(q)) return 2;
    if (i.category.toLowerCase().includes(q)) return 3;
    if (i.tags.some((t) => t.toLowerCase().includes(q))) return 4;
    return -1;
  };
  return data.icons
    .map((icon) => ({ icon, r: rank(icon) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.icon.title.localeCompare(b.icon.title))
    .map((x) => x.icon)
    .slice(0, limit);
}

const UI_PREVIEW_PX = 192;
const FLAG_PREVIEW_BATCH = 20;

// Some flag SVGs clip a transformed group with an offset clipPath, which Raycast renders
// blank. The clip only trims overflow the viewBox already cuts, so dropping it is lossless.
function stripClipPaths(svg: string): string {
  return svg
    .replace(/<clipPath[\s\S]*?<\/clipPath>/g, "")
    .replace(/\sclip-path="url\([^)]*\)"/g, "")
    .replace(/<defs>\s*<\/defs>/g, "");
}

/** Slug to preview data URI for the flag grid, with clip paths removed so every flag renders. */
export async function fetchFlagImages(
  slugs: string[],
  variant: string,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (let i = 0; i < slugs.length; i += FLAG_PREVIEW_BATCH) {
    await Promise.all(
      slugs.slice(i, i + FLAG_PREVIEW_BATCH).map(async (slug) => {
        const uri = await fetchCrispDataUri(
          getIconUrl(slug, variant),
          "#000000",
          UI_PREVIEW_PX,
        );
        if (uri) out[slug] = uri;
      }),
    );
  }
  return out;
}
const UI_BROWSE_SET = "launch";
const UI_BROWSE_COUNT = 48;
const UI_PREVIEW_BATCH = 20;

// UI SVGs declare width and height 24, so Raycast rasterizes them at 24px and
// scales up, which looks blurry. Re-declaring a larger size renders them crisp.
// currentColor is also replaced with a fixed ink so every look stays visible on any theme.
function toCrispDataUri(svg: string, ink: string, px = UI_PREVIEW_PX): string {
  const sized = stripClipPaths(svg)
    .replace(/currentColor/g, ink)
    .replace(/^(<svg[^>]*?)\swidth="[^"]*"/, `$1 width="${px}"`)
    .replace(/^(<svg[^>]*?)\sheight="[^"]*"/, `$1 height="${px}"`);
  return `data:image/svg+xml;base64,${Buffer.from(sized).toString("base64")}`;
}

/** One SVG as a crisp data URI at the given pixel size, or null when it cannot be loaded. */
export async function fetchCrispDataUri(
  url: string,
  ink: string,
  px: number,
): Promise<string | null> {
  const svg = await fetchSvg(url);
  return svg.startsWith("<svg") ? toCrispDataUri(svg, ink, px) : null;
}

/** Slug to crisp data URI for the grid previews; icons that fail to load are left out. */
export async function fetchUiIconImages(
  slugs: string[],
  look: string,
  ink: string,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (let i = 0; i < slugs.length; i += UI_PREVIEW_BATCH) {
    await Promise.all(
      slugs.slice(i, i + UI_PREVIEW_BATCH).map(async (slug) => {
        const svg = await fetchSvg(getUiIconUrl(slug, look));
        if (svg.startsWith("<svg")) out[slug] = toCrispDataUri(svg, ink);
      }),
    );
  }
  return out;
}

const UI_SIMILAR_LIMIT = 8;

/** Icons from the same category ranked by shared tags, most alike first. */
export async function findSimilarUiIcons(
  slug: string,
  limit = UI_SIMILAR_LIMIT,
): Promise<UiIconEntry[]> {
  const data = await fetchUiManifest();
  const base = data.icons.find((i) => i.slug === slug);
  if (!base) return [];
  const tags = new Set(base.tags.map((t) => t.toLowerCase()));
  return data.icons
    .filter((i) => i.slug !== slug)
    .map((icon) => ({
      icon,
      score:
        icon.tags.filter((t) => tags.has(t.toLowerCase())).length * 2 +
        (icon.category === base.category ? 1 : 0),
    }))
    .filter((x) => x.score > 0)
    .sort(
      (a, b) => b.score - a.score || a.icon.title.localeCompare(b.icon.title),
    )
    .slice(0, limit)
    .map((x) => x.icon);
}

export function getUiCdnUrl(slug: string, look: string): string {
  return `https://cdn.jsdelivr.net/npm/@thesvg/ui/dist/svg/${slug}/${look}.svg`;
}

export function getUiIconUrl(slug: string, look: string): string {
  return `${BASE_URL}/ui/${slug}/${look}.svg`;
}

export function getUiIconPageUrl(slug: string): string {
  return `${BASE_URL}/ui/${slug}`;
}
