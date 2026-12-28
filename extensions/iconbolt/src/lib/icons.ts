// What an icon is called and where it lives. Nothing here needs Raycast, so the
// tests can load this file in plain Node.

const API_ORIGIN = "https://api.iconbolt.com";
const SITE_ORIGIN = "https://www.iconbolt.com";

/** An icon, reduced to what its URLs are made of, as thousands are cached. */
export interface IconRef {
  name: string;
  slug: string;
  /** The slug of the icon's set. */
  set: string;
}

export interface IconSet {
  name: string;
  slug: string;
  /** The slug of the set's style. */
  style: string;
  count: number;
  featured: boolean;
  /** The slugs of up to nine of the set's icons, to show with its name. */
  preview: string[];
}

export interface SetCredits {
  name: string;
  author: { name: string; url: string };
  license: { name: string; url: string };
}

export const styles = [
  { slug: "outline", name: "Outline" },
  { slug: "glyph", name: "Glyph" },
  { slug: "filled-outline", name: "Filled Outline" },
  { slug: "flat", name: "Flat" },
];

// Slugs can contain quotes, parentheses and asterisks, which encodeURIComponent
// partly leaves alone but which end a Markdown image early.
const encodeSlug = (slug: string) =>
  encodeURIComponent(slug).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

const iconPath = ({ set, slug }: IconRef) => `/iconsets/${encodeSlug(set)}/${encodeSlug(slug)}`;

export const svgURL = (icon: IconRef) => `${SITE_ORIGIN}${iconPath(icon)}.svg`;
export const iconPageURL = (icon: IconRef) => SITE_ORIGIN + iconPath(icon);
export const iconAPIURL = (icon: IconRef) => API_ORIGIN + iconPath(icon);
export const setPageURL = (set: string) => `${SITE_ORIGIN}/iconsets/${encodeSlug(set)}`;
export const setAPIURL = (set: string) => `${API_ORIGIN}/iconsets/${encodeSlug(set)}`;
export const setsAPIURL = `${API_ORIGIN}/iconsets`;
/** Tells where the search server is and the key for it. */
export const searchConfigAPIURL = `${API_ORIGIN}/search-config`;

/** Reads an icon's slug from its SVG URL: …/iconsets/<set>/<icon>.svg */
export const slugFromSVGURL = (url: string) => url.slice(url.lastIndexOf("/") + 1).replace(/\.svg$/, "");

/**
 * A name fit for display. Some sets name files with the name twice, or followed
 * by its long form and search tags, so long names are cut where the first word
 * recurs, or after six words. The website does the same.
 */
export function iconTitle({ name }: IconRef) {
  const words = name
    .trim()
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  const half = words.length / 2;
  if (half >= 2 && words.slice(0, half).join(" ") === words.slice(half).join(" ")) words.length = half;
  if (words.length > 6) {
    const recurrence = words.indexOf(words[0], 1);
    words.length = recurrence >= 2 ? Math.min(recurrence, 6) : 6;
  }
  return words.join(" ");
}

/** Names the icon, its author, source and license, as Creative Commons licenses ask. */
export const attribution = (icon: IconRef, { name, author, license }: SetCredits) =>
  `“${iconTitle(icon)}” icon from ${name} by ${author.name} (${author.url}), license: ${license.name} (${license.url})`;

/** Puts a comment right inside the <svg> tag, so the code still starts like any other SVG. */
export const withComment = (svg: string, comment: string) =>
  svg.replace(/<svg(?:"[^"]*"|'[^']*'|[^"'>])*>/, (tag) => `${tag}<!-- ${comment.replace(/-{2,}/g, "-")} -->`);

export const formatName = (format: string) => (format === "webp" ? "WebP" : format.toUpperCase());

// Rows of two large, three medium and four small icons, as on the website's cards.
const previewPlaces = [
  { count: 2, size: 64, top: 24 },
  { count: 3, size: 48, top: 112 },
  { count: 4, size: 32, top: 184 },
].flatMap(({ count, size, top }) =>
  Array.from({ length: count }, (_, index) => ({ size, top, left: 24 + (272 / count) * (index + 0.5) - size / 2 })),
);

/**
 * Puts a set's icons together in one image, as a grid item takes no more. They
 * are nested rather than embedded, as embedded images are lost under a tint. The
 * image is narrower than its 4:3 card, as Raycast fills a tinted one with colour
 * before cutting out the icons, which would shimmer along the rounded corners.
 */
export function previewImage(svgs: string[]) {
  const icons = svgs
    .slice(0, previewPlaces.length)
    .map((svg, index) => nestedSVG(svg, `i${index}-`, previewPlaces[index]));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="40 0 240 240">${icons.join("")}</svg>`;
}

/** An SVG to put in another, with a prefix to keep its ids and classes apart from the others'. */
function nestedSVG(svg: string, prefix: string, { size, top, left }: (typeof previewPlaces)[number]) {
  // Illustrator declares its namespaces in front of the tag, where they are cut off.
  for (const [, name, value] of svg.matchAll(/<!ENTITY (\S+) "([^"]*)">/g)) svg = svg.replaceAll(`&${name};`, value);
  const start = svg.indexOf("<svg");
  const end = svg.indexOf(">", start);
  const root = svg.slice(start, end);
  const length = (name: string) => Number.parseFloat(root.match(new RegExp(`\\s${name}="([^"]+)"`))?.[1] ?? "") || 24;
  const viewBox = root.includes("viewBox=") ? "" : ` viewBox="0 0 ${length("width")} ${length("height")}"`;
  const place = `<svg x="${left}" y="${top}" width="${size}" height="${size}"${viewBox}`;
  return (place + root.slice(4).replace(/\s(x|y|width|height)="[^"]*"/g, "") + svg.slice(end))
    .replace(/(\sid=")/g, `$1${prefix}`)
    .replace(/(url\(["']?#|href="#)/g, `$1${prefix}`)
    .replace(/\sclass="([^"]*)"/g, (_, names: string) => ` class="${names.trim().replace(/\S+/g, `${prefix}$&`)}"`)
    .replace(/<style[^]*?<\/style>/g, (style) => style.replace(/\.(?=[a-z_])/gi, `.${prefix}`));
}

// Drawn in one colour, although their style usually has several.
const singleColorSets = [
  "anron-duotone",
  "iconsax-bulk",
  "iconstica-duotone",
  "iconstica-mono",
  "pepicons-print",
  "phosphor-duotone",
];

/**
 * Whether an icon is drawn in one colour. Nearly all of those are black, so they
 * need a tint to show on a dark window; a tint would flatten the others.
 */
export const isSingleColor = (set: string, style: string | undefined) =>
  style === "outline" || style === "glyph" || singleColorSets.includes(set);

/** A file name every system accepts; the longest slugs have 194 characters. */
export function fileName({ slug }: IconRef, extension: string) {
  const base = slug
    .replace(/[<>:"/\\|?*]/g, "")
    .slice(0, 100)
    .replace(/^[.-]+|[.-]+$/g, "");
  return `${base || "icon"}.${extension}`;
}

/** The icons or sets whose names have a word starting with each word of the query. */
export function filterByName<T extends { name: string }>(list: T[], query: string) {
  const split = (text: string) =>
    text
      .toLowerCase()
      .split(/[\s_-]+/)
      .filter(Boolean);
  const words = split(query);
  if (!words.length) return list;
  return list.filter(({ name }) => {
    const parts = split(name);
    return words.every((word) => parts.some((part) => part.startsWith(word)));
  });
}
