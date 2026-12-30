type Appearance = "light" | "dark";
type Row = {
  label: string;
  value: string;
  icon?: string;
  tags?: string[];
};
type Badge = {
  id: string;
  badgeUrl: string;
  earned: boolean;
  dateEarned?: string;
};

export type DetailPresentation = {
  appearance: Appearance;
  title: string;
  coverMarkdown: string;
  achievementSupported: boolean;
  achievementLoading: boolean;
  credentialsMissing: boolean;
  achievements: {
    earned: number;
    total: number;
    earnedPoints?: number;
    totalPoints?: number;
    pointsVerified?: boolean;
    achievements: Badge[];
  } | null;
  badgeImages?: ReadonlyMap<string, string>;
  badgeImagesLoading?: boolean;
  playStats?: { playCount: number; lastPlayed: string };
  meta?: {
    rating?: number;
    release_year?: number | string;
    developer?: string;
    publisher?: string;
    genres?: string[];
  };
  system?: string;
  core?: string;
  format?: string;
  location?: string;
  fullPath?: string;
};

const palettes = {
  dark: {
    surface: "#a5a9ae",
    opacity: 0.08,
    border: "#494c50",
    divider: "#373a3d",
    label: "#c2c5c8",
    text: "#f4f5f6",
    green: "#3aef70",
    track: "#494c50",
    tag: "#393d40",
    gold: "#ffc94f",
  },
  light: {
    surface: "#535b60",
    opacity: 0.07,
    border: "#b5babd",
    divider: "#A5A5AA",
    label: "#485057",
    text: "#202428",
    green: "#098040",
    track: "#B1AEB8",
    tag: "#C9C6D0",
    tagText: "#25272B",
    gold: "#C98A12",
  },
};

function escapeXml(value: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;",
  };
  return Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? 0;
    if (
      (code < 32 && code !== 9 && code !== 10 && code !== 13) ||
      (code >= 0xd800 && code <= 0xdfff) ||
      code === 0xfffe ||
      code === 0xffff
    )
      return "�";
    return entities[character] ?? character;
  }).join("");
}

function escapeMarkdown(value: string): string {
  const special = "\\`*_{}[]()#!|";
  return Array.from(value, (character) => {
    if (character === "&") return "&amp;";
    if (character === "<") return "&lt;";
    if (character === ">") return "&gt;";
    if (character === "\r" || character === "\n") return " ";
    return special.includes(character) ? `\\${character}` : character;
  }).join("");
}

function available(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const cleaned = value.trim();
  return (
    cleaned.length > 0 &&
    !/^(?:n\/?a|unknown|not available|undefined|null|invalid date|[-–—]+)$/i.test(
      cleaned,
    )
  );
}

function numberAvailable(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function glyphWidth(unit: string): number {
  if (/\s/u.test(unit)) return 4;
  if (/[MW@%&]/u.test(unit)) return 11;
  if (Array.from(unit).some((c) => (c.codePointAt(0) ?? 0) > 127)) return 13;
  return 8;
}

function wrapValue(value: string, limit = 250): string[] {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const units = Array.from(segmenter.segment(value), (part) => part.segment);
  const lines: string[] = [];
  while (units.length) {
    let count = 0,
      width = 0,
      lastSpace = 0;
    while (count < units.length) {
      const unit = units[count];
      const size = glyphWidth(unit);
      if (width + size > limit && count > 0) break;
      width += size;
      count++;
      if (/\s/u.test(unit)) lastSpace = count;
    }
    if (count < units.length && lastSpace > 0) count = lastSpace;
    lines.push(units.splice(0, count).join(""));
  }
  return lines.length ? lines : [""];
}

function estimatedTextWidth(value: string, fontSize = 12): number {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const units = Array.from(segmenter.segment(value), (part) => part.segment);
  return (
    units.reduce((width, unit) => width + glyphWidth(unit), 0) * (fontSize / 12)
  );
}

// Segoe UI Bold advances measured with GDI+ GenericTypographic at 24 px,
// normalized to 12 px. Native Markdown font metrics are not exposed at runtime.
const titleGlyphAdvancesAt12: Record<string, number> = {
  " ": 3.311,
  "!": 3.926,
  '"': 5.918,
  "#": 7.107,
  $: 6.902,
  "%": 10.406,
  "&": 10.195,
  "'": 3.516,
  "(": 4.43,
  ")": 4.43,
  "*": 5.461,
  "+": 8.484,
  ",": 3.252,
  "-": 4.852,
  ".": 3.252,
  "/": 5.32,
  "0": 6.902,
  "1": 6.902,
  "2": 6.902,
  "3": 6.902,
  "4": 6.902,
  "5": 6.902,
  "6": 6.902,
  "7": 6.902,
  "8": 6.902,
  "9": 6.902,
  ":": 3.252,
  ";": 3.252,
  "<": 8.484,
  "=": 8.484,
  ">": 8.484,
  "?": 5.256,
  "@": 11.449,
  A: 8.438,
  B: 7.693,
  C: 7.488,
  D: 8.848,
  E: 6.387,
  F: 6.24,
  G: 8.531,
  H: 9.193,
  I: 3.803,
  J: 5.344,
  K: 7.787,
  L: 6.135,
  M: 11.484,
  N: 9.48,
  O: 9.1,
  P: 7.371,
  Q: 9.1,
  R: 7.834,
  S: 6.727,
  T: 7.031,
  U: 8.678,
  V: 8.004,
  W: 12.059,
  X: 7.863,
  Y: 7.283,
  Z: 7.283,
  "[": 4.43,
  "\\": 5.232,
  "]": 4.43,
  "^": 8.484,
  _: 4.98,
  "`": 3.768,
  a: 6.457,
  b: 7.441,
  c: 5.76,
  d: 7.43,
  e: 6.492,
  f: 4.6,
  g: 7.43,
  h: 7.225,
  i: 3.41,
  j: 3.41,
  k: 6.709,
  l: 3.41,
  m: 10.992,
  n: 7.26,
  o: 7.336,
  p: 7.441,
  q: 7.43,
  r: 4.775,
  s: 5.279,
  t: 4.67,
  u: 7.26,
  v: 6.504,
  w: 9.568,
  x: 6.627,
  y: 6.457,
  z: 5.748,
  "{": 4.43,
  "|": 3.914,
  "}": 4.43,
  "~": 8.484,
};

function titleGlyphWidth(unit: string): number {
  const measured = titleGlyphAdvancesAt12[unit];
  if (measured !== undefined) return measured;
  if (/\s/u.test(unit)) return titleGlyphAdvancesAt12[" "];
  const codePoints = Array.from(unit);
  if (codePoints.some((character) => (character.codePointAt(0) ?? 0) > 127)) {
    return 12 * codePoints.length;
  }
  return titleGlyphAdvancesAt12["?"];
}

function measuredTitleTextWidth(value: string, fontSize: number): number {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const units = Array.from(segmenter.segment(value), (part) => part.segment);
  return (
    units.reduce((width, unit) => width + titleGlyphWidth(unit), 0) *
    (fontSize / 12)
  );
}
function wrapPathValue(value: string, limit: number): string[] {
  if (estimatedTextWidth(value) <= limit) return [value];
  const extension = value.match(/\.[a-z0-9]{1,8}$/i)?.[0];
  if (!extension) return wrapValue(value, limit);

  const body = value.slice(0, -extension.length);
  const lines = wrapValue(body, limit);
  const last = lines.pop() ?? "";
  const extensionWidth = estimatedTextWidth(extension);
  if (estimatedTextWidth(last) + extensionWidth <= limit) {
    lines.push(last + extension);
    return lines;
  }

  const reservedWidth = Math.max(1, limit - extensionWidth);
  const finalParts = wrapValue(last, reservedWidth);
  lines.push(...finalParts.slice(0, -1), (finalParts.at(-1) ?? "") + extension);
  return lines;
}

const iconPaths: Record<string, string> = {
  rating:
    '<path d="m8 1.5 1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.3l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/>',
  calendar:
    '<rect x="2" y="3" width="12" height="11" rx="2"/><path d="M5 1.5v3M11 1.5v3M2 6.5h12"/>',
  play: '<circle cx="8" cy="8" r="6"/><path d="m6.5 5 4 3-4 3z"/>',
  clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4v4l2.8 1.8"/>',
  system:
    '<rect x="3" y="3" width="10" height="10" rx="1.5"/><path d="M6 6h4v4H6zM1 5h2M1 11h2M13 5h2M13 11h2"/>',
  core: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2"/><path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15"/>',
  format: '<path d="M4 1.5h5l3 3V14H4zM9 1.5v3h3M6 8h4M6 10.5h4"/>',
  location: '<path d="M1.5 4h5l1.4 1.5h6.6v7.5h-13z"/>',
  path: '<path d="M3 2.5h10v11H3zM5.5 5h5M5.5 8h5M5.5 11h3"/>',
  stats: '<path d="M2 14h12M4 11V7m4 4V3m4 8V5"/>',
  info: '<circle cx="8" cy="8" r="6.5"/><path d="M8 7v4.5M8 4.5h.01"/>',
  developer:
    '<circle cx="8" cy="5" r="2.5"/><path d="M2.5 14v-1.5a5.5 5.5 0 0 1 11 0V14"/>',
  publisher:
    '<path d="M3 14V3h7v11M10 7h3v7M1.5 14h13M5.5 5.5h2M5.5 8h2M5.5 10.5h2"/>',
  genres: '<path d="M2 2h5l7 7-5 5-7-7zM5 5h.01"/>',
  points:
    '<ellipse cx="8" cy="4" rx="5.5" ry="2"/><path d="M2.5 4v7.5c0 2.7 11 2.7 11 0V4M2.5 8c0 2.7 11 2.7 11 0"/>',
  trophy:
    '<path d="M5 2h6v3.5c0 2-1.3 3.5-3 3.5S5 7.5 5 5.5zM5 3H2.5c0 2.5 1 3.5 2.6 3.5M11 3h2.5c0 2.5-1 3.5-2.6 3.5M8 9v3M5.5 14h5M6 12h4"/>',
};

const panelWidth = 420;
const cardGap = 8;
const achievementWidth = 247;
const badgeSize = 32;
const padding = 16;
const headerBaseline = 27;
const headerHeight = 41;
const firstRowBaseline = 61;
const rowHeight = 28;
const lineHeight = 18;
const statisticLabelValueSpacing = lineHeight + 5;
const tagLineHeight = 26;
const labelX = 37;
const fullPathLabelWidth = 45.43;
const fullPathMinimumGap = 8;
const fullPathIconRight = padding + 13 + 0.65;
const headingTextX = 41;
const primaryHeadingIconGap = 8;
const primaryHeadingIconScale = 1.125;
const primaryHeadingStrokeWidth = 1.3;
const primaryHeadingRightBounds: Record<string, number> = {
  trophy: 13.5,
  stats: 14,
  info: 14.5,
  system: 15,
};

function fullPathValueLeft(): number {
  return (
    Math.max(labelX + fullPathLabelWidth, fullPathIconRight) +
    fullPathMinimumGap
  );
}

function primaryHeadingIconX(name: string): number {
  const rightBound = primaryHeadingRightBounds[name];
  return rightBound === undefined
    ? padding
    : Number(
        (
          headingTextX -
          primaryHeadingIconGap -
          primaryHeadingIconScale * (rightBound + primaryHeadingStrokeWidth / 2)
        ).toFixed(6),
      );
}

type Palette = (typeof palettes)[Appearance] & { tagText?: string };
type Card = {
  title: string;
  icon: string;
  color: string;
  body: string;
  height: number;
};

function icon(
  name: string | undefined,
  x: number,
  y: number,
  color: string,
  heading = false,
): string {
  if (!name || !iconPaths[name]) return "";
  const position = heading
    ? `translate(${x} ${y - 14}) scale(1.125)`
    : `translate(${x} ${y - 12})`;
  return `<g transform="${position}" fill="none" stroke="${color}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name]}</g>`;
}

function svgText(
  value: string,
  x: number,
  y: number,
  color: string,
  attrs = "",
): string {
  return `<text x="${x}" y="${y}" fill="${color}" ${attrs} xml:space="preserve">${escapeXml(value)}</text>`;
}

function rule(left: number, right: number, y: number, colors: Palette): string {
  return `<path d="M${left} ${y}H${right}" stroke="${colors.divider}"/>`;
}

function frame(
  card: Card,
  x: number,
  width: number,
  height: number,
  colors: Palette,
  centerHeading = false,
): string {
  const headingSize = width === panelWidth ? 16 : 14;
  const headingX = centerHeading
    ? (width - measuredTitleTextWidth(card.title, headingSize)) / 2
    : headingTextX;
  const headingIconX = primaryHeadingIconX(card.icon) + headingX - headingTextX;
  return `<g transform="translate(${x} 0)"><rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="url(#surface)" stroke="${colors.border}"/>${icon(card.icon, headingIconX, headerBaseline, card.color, true)}${svgText(card.title, headingX, headerBaseline, colors.text, `font-size="${headingSize}" font-weight="700"`)}${rule(padding, width - padding, headerHeight, colors)}${card.body}</g>`;
}

function panel(
  alt: string,
  height: number,
  content: string,
  colors: Palette,
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${panelWidth}" height="${height}" viewBox="0 0 ${panelWidth} ${height}"><defs><linearGradient id="surface" x2="0" y2="1"><stop offset="0" stop-color="${colors.surface}" stop-opacity="${colors.opacity}"/><stop offset="1" stop-color="${colors.surface}" stop-opacity="0"/></linearGradient></defs><g font-family="Segoe UI, Arial, sans-serif" font-size="12">${content}</g></svg>`;
  return `![${escapeMarkdown(alt)}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}?raycast-width=${panelWidth}&raycast-height=${height})`;
}

function section(
  title: string,
  sectionIcon: string,
  rows: Row[],
  colors: Palette,
): string {
  const right = panelWidth - padding;
  const valueLeft = 150;
  const valueWidth = right - valueLeft;
  let y = firstRowBaseline;
  const body = rows
    .map((row) => {
      const top = y;
      const isFullPath = row.label === "Full Path";
      const rowValueWidth =
        right - (isFullPath ? fullPathValueLeft() : valueLeft);
      let extraHeight: number;
      let value: string;
      if (row.tags?.length) {
        const lines: { text: string; width: number }[][] = [[]];
        let occupied = 0;
        for (const tag of row.tags) {
          for (const part of wrapValue(tag, valueWidth - 20)) {
            const width = Math.min(
              valueWidth,
              Array.from(part).reduce((sum, c) => sum + glyphWidth(c), 0) + 20,
            );
            if (occupied && occupied + 6 + width > valueWidth) {
              lines.push([]);
              occupied = 0;
            }
            lines[lines.length - 1].push({ text: part, width });
            occupied += (occupied ? 6 : 0) + width;
          }
        }
        value = lines
          .map((line, rowIndex) => {
            let x =
              right -
              line.reduce((sum, item) => sum + item.width, 0) -
              (line.length - 1) * 6;
            return line
              .map((item) => {
                const baseline = top + rowIndex * tagLineHeight;
                const tag = `<rect x="${x}" y="${baseline - 15}" width="${item.width}" height="22" rx="5" fill="${colors.tag}"/>${svgText(item.text, x + item.width / 2, baseline, colors.tagText ?? colors.text, 'text-anchor="middle"')}`;
                x += item.width + 6;
                return tag;
              })
              .join("");
          })
          .join("");
        extraHeight = (lines.length - 1) * tagLineHeight;
      } else {
        const lines = isFullPath
          ? wrapPathValue(row.value, rowValueWidth)
          : wrapValue(row.value, valueWidth - 4);
        value = lines
          .map((line, lineIndex) =>
            svgText(
              line,
              right,
              top + lineIndex * lineHeight,
              colors.text,
              'text-anchor="end" font-weight="500"',
            ),
          )
          .join("");
        extraHeight = (lines.length - 1) * lineHeight;
      }
      y += rowHeight + extraHeight;
      const baseline = top + extraHeight / 2;
      const marker = icon(
        row.icon,
        padding,
        baseline,
        row.icon === "rating" ? colors.gold : colors.label,
      );
      const label = svgText(row.label, labelX, baseline, colors.label);
      return marker + label + value;
    })
    .join("");
  const card = {
    title,
    icon: sectionIcon,
    color: colors.green,
    body,
    height: y - rowHeight + padding,
  };
  const alt = [title, ...rows.map((row) => `${row.label}: ${row.value}`)].join(
    "; ",
  );
  return panel(
    alt,
    card.height,
    frame(card, 0, panelWidth, card.height, colors),
    colors,
  );
}

function timestamp(value: string | undefined): number {
  // The API emits "YYYY-MM-DD HH:mm:ss" with a common time base.
  if (
    !value ||
    !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(
      value,
    )
  )
    return NaN;
  const iso = value.replace(" ", "T");
  const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (
    !Number.isFinite(day.getTime()) ||
    day.toISOString().slice(0, 10) !== iso.slice(0, 10)
  )
    return NaN;
  return Date.parse(/[Z+-]/.test(iso.slice(19)) ? iso : iso + "Z");
}

export function selectRecentBadges(achievements: readonly Badge[]) {
  const earned = achievements.filter(
    (badge) => badge.earned && available(badge.badgeUrl),
  );
  const dated = earned.map((badge) => ({
    badge,
    time: timestamp(badge.dateEarned),
  }));
  const reliable = dated.every(({ time }) => Number.isFinite(time));
  return {
    heading: reliable ? "Recent Unlocks" : "Earned Achievements",
    badges: (reliable
      ? dated.sort((a, b) => b.time - a.time).map(({ badge }) => badge)
      : earned
    ).slice(0, 5),
  };
}

function badgeMarkdown(source: string): string {
  const url = source
    .replace(/ /g, "%20")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
  return `![Achievement badge](${url}${url.includes("?") ? "&" : "?"}raycast-width=${badgeSize})`;
}

function achievementCard(
  data: DetailPresentation,
  colors: Palette,
  width: number,
): { card: Card; alt: string; fallback: string } | undefined {
  if (!data.achievementSupported || data.credentialsMissing) return;
  const a = data.achievements;
  const card = {
    title: "Achievements",
    icon: "trophy",
    color: colors.gold,
    body: "",
    height: firstRowBaseline + padding,
  };
  if (
    !a ||
    !numberAvailable(a.total) ||
    !numberAvailable(a.earned) ||
    a.total === 0 ||
    a.earned > a.total
  ) {
    return;
  }

  const ratio = a.earned / a.total;
  const completion = `${a.earned} / ${a.total} (${Math.round(ratio * 100)}%)`;
  const right = width - padding;
  const center = width / 2;
  const track = width - 2 * padding;
  const alt = ["Achievements", completion];
  let y = firstRowBaseline;
  // Reserve space for the wider heading before placing counts on the same line.
  if (wrapValue(completion, width - 152).length === 1) {
    card.body += svgText(
      completion,
      right,
      headerBaseline,
      colors.text,
      'font-size="11" font-weight="600" text-anchor="end"',
    );
  } else {
    for (const line of wrapValue(completion, track)) {
      card.body += svgText(line, right, y, colors.text, 'text-anchor="end"');
      y += lineHeight;
    }
  }
  const barY = y - 7;
  card.body += `<rect x="${padding}" y="${barY}" width="${track}" height="7" rx="3.5" fill="${colors.track}"/>`;
  if (ratio > 0)
    card.body += `<rect x="${padding}" y="${barY}" width="${track * ratio}" height="7" rx="3.5" fill="${colors.gold}"/>`;
  if (a.earned === a.total) {
    y += rowHeight;
    card.body += svgText(
      "Beaten",
      center,
      y,
      colors.gold,
      'text-anchor="middle" font-weight="700"',
    );
    alt.push("Beaten");
  }

  const { heading, badges } = selectRecentBadges(a.achievements);
  let fallback = "";
  let badgesRendered = false;
  if (badges.length && !data.badgeImagesLoading) {
    const images = badges.map(({ badgeUrl }) =>
      data.badgeImages?.get(badgeUrl),
    );
    if (images.every(Boolean)) {
      y += 24;
      card.body += svgText(
        heading,
        center,
        y,
        colors.label,
        'text-anchor="middle"',
      );
      const spacing = 7;
      const left =
        center -
        (badgeSize * badges.length + spacing * (badges.length - 1)) / 2;
      images.forEach((image, index) => {
        const x = left + index * (badgeSize + spacing);
        card.body += `<image x="${x}" y="${y + 8}" width="${badgeSize}" height="${badgeSize}" preserveAspectRatio="xMidYMid meet" xlink:href="${escapeXml(image ?? "")}"/>`;
      });
      y += badgeSize + 9;
      badgesRendered = true;
      alt.push(heading);
    } else {
      fallback = `<div align="center">\n\n**${heading}**  \n${badges.map(({ badgeUrl }, index) => badgeMarkdown(images[index] ?? badgeUrl)).join(" ")}\n\n</div>`;
    }
  }

  const earned =
    a.pointsVerified && numberAvailable(a.earnedPoints)
      ? a.earnedPoints
      : undefined;
  const total =
    a.pointsVerified && numberAvailable(a.totalPoints)
      ? a.totalPoints
      : undefined;
  if (earned !== undefined || total !== undefined) {
    const label =
      earned !== undefined && total !== undefined
        ? "Game Points"
        : earned !== undefined
          ? "Earned Points"
          : "Total Points";
    const value =
      earned !== undefined && total !== undefined
        ? `${earned} / ${total} Pts`
        : `${earned ?? total} Pts`;
    y += rowHeight - (badgesRendered ? 5 : 0);
    card.body +=
      icon("points", padding, y, colors.label) +
      svgText(label, labelX, y, colors.label);
    for (const [index, line] of wrapValue(value, width - 136).entries()) {
      if (index > 0) y += lineHeight;
      card.body += svgText(
        line,
        right,
        y,
        colors.text,
        'text-anchor="end" font-weight="600"',
      );
    }
    alt.push(`${label}: ${value}`);
  }
  card.height = y + padding;
  return { card, alt: alt.join("; "), fallback };
}

// Rounded advances measured for these labels in 12-unit Segoe UI.
const statisticLabelWidths = { "Play Count": 57, "Last Played": 59 };
type Statistic = {
  label: keyof typeof statisticLabelWidths;
  icon: "play" | "clock";
  values: string[];
};

function statistics(stats: DetailPresentation["playStats"]): Statistic[] {
  const out: Statistic[] = [];
  if (numberAvailable(stats?.playCount)) {
    out.push({
      label: "Play Count",
      icon: "play",
      values: [String(stats.playCount)],
    });
  }
  if (available(stats?.lastPlayed)) {
    const date = new Date(stats.lastPlayed);
    if (Number.isFinite(date.getTime())) {
      out.push({
        label: "Last Played",
        icon: "clock",
        values: [
          date.toLocaleDateString(undefined, { dateStyle: "short" }),
          date.toLocaleTimeString(undefined, { timeStyle: "short" }),
        ],
      });
    }
  }
  return out;
}

function statisticValueLayout(
  values: string[],
  usableWidth: number,
): { lines: string[]; fontSize: number } {
  if (values.length > 1) {
    const combined = values.join(" ");
    if (estimatedTextWidth(combined) <= usableWidth - 8) {
      return { lines: [combined], fontSize: 12 };
    }
    if (estimatedTextWidth(combined, 11) <= usableWidth - 8) {
      return { lines: [combined], fontSize: 11 };
    }
    return {
      lines: values.flatMap((value) => wrapValue(value, usableWidth - 4)),
      fontSize: 12,
    };
  }

  return {
    lines: values.flatMap((value) => wrapValue(value, usableWidth - 4)),
    fontSize: 12,
  };
}

function statisticsCard(
  stats: Statistic[],
  width: number,
  colors: Palette,
  targetHeight?: number,
): Card {
  const fullWidth = width === panelWidth;
  const horizontal = fullWidth && stats.length > 1;
  const cellWidth = horizontal ? width / stats.length : width;
  const usableWidth = cellWidth - 2 * padding;
  const cells = stats.map(({ values, ...stat }, index) => ({
    ...stat,
    center: cellWidth * (horizontal ? index + 0.5 : 0.5),
    ...statisticValueLayout(values, usableWidth),
  }));
  const sharedLines = Math.max(...cells.map(({ lines }) => lines.length));
  // Both statistic icons use an x=8 circle with r=6 and a 1.3-unit stroke.
  const iconInkWidth = 13.3;
  const iconInkInset = (16 - iconInkWidth) / 2;
  const iconGap = 5;
  const compact = !fullWidth && cells.length === 2;

  if (compact) {
    const ascent = 12;
    const descent = 4;
    const headingValueSpacing = 22;

    const blockHeights = cells.map(
      ({ lines }) =>
        ascent +
        headingValueSpacing +
        (lines.length - 1) * lineHeight +
        descent,
    );

    const contentHeight = blockHeights.reduce((sum, height) => sum + height, 0);

    const height = Math.max(
      targetHeight ?? 0,
      headerHeight + contentHeight + 24,
    );

    const gap = (height - headerHeight - contentHeight) / 3;

    const outerGap = gap + 2;
    const middleGap = gap - 4;

    let top = headerHeight + outerGap;

    const body = cells
      .map(({ label, icon: marker, center, lines, fontSize }, index) => {
        const labelY = top + ascent;
        const valueY = labelY + headingValueSpacing;

        const labelWidth = statisticLabelWidths[label];
        const groupWidth = iconInkWidth + iconGap + labelWidth;
        const groupLeft = center - groupWidth / 2;

        const heading =
          icon(marker, groupLeft - iconInkInset, labelY, colors.label) +
          svgText(
            label,
            groupLeft + iconInkWidth + iconGap,
            labelY,
            colors.label,
            `textLength="${labelWidth}" lengthAdjust="spacingAndGlyphs"`,
          );

        const value = lines
          .map((line, lineIndex) =>
            svgText(
              line,
              center,
              valueY + lineIndex * lineHeight,
              colors.text,
              `text-anchor="middle" font-weight="700" font-size="${fontSize}"`,
            ),
          )
          .join("");

        top += blockHeights[index] + middleGap;

        return heading + value;
      })
      .join("");

    return {
      title: "Play Statistics",
      icon: "stats",
      color: colors.green,
      body,
      height,
    };
  }

  let labelY = firstRowBaseline + 6;
  let height = 0;

  const body = cells
    .map(({ label, icon: marker, center, lines, fontSize }) => {
      const labelWidth = statisticLabelWidths[label];
      const groupWidth = iconInkWidth + iconGap + labelWidth;
      const groupLeft = center - groupWidth / 2;
      const labelLeft = groupLeft + iconInkWidth + iconGap;

      const heading =
        icon(marker, groupLeft - iconInkInset, labelY, colors.label) +
        svgText(
          label,
          labelLeft,
          labelY,
          colors.label,
          `textLength="${labelWidth}" lengthAdjust="spacingAndGlyphs"`,
        );

      const slots = horizontal ? sharedLines : lines.length;
      const firstValueY =
        labelY +
        statisticLabelValueSpacing +
        ((slots - lines.length) * lineHeight) / 2;

      const value = lines
        .map((line, index) =>
          svgText(
            line,
            center,
            firstValueY + index * lineHeight,
            colors.text,
            'text-anchor="middle" font-weight="700" font-size="' +
              fontSize +
              '"',
          ),
        )
        .join("");

      const lastSlotY =
        labelY + statisticLabelValueSpacing + (slots - 1) * lineHeight;

      height = lastSlotY + padding;
      if (!horizontal) labelY = lastSlotY + rowHeight;

      return heading + value;
    })
    .join("");

  return {
    title: "Play Statistics",
    icon: "stats",
    color: colors.green,
    body,
    height,
  };
}

const titleSvgViewportWidth = 500;
const titleSvgViewportHeight = 44;
const titleSvgLeftInset = 0;
const titleSvgRightInset = 0;
const titleSvgMaximumFontSize = 30;
const titleSvgFontFamily = "Segoe UI, Arial, sans-serif";

function titleSvgMarkdown(title: string, appearance: Appearance): string {
  const displayTitle = title.replace(/[\r\n]+/gu, " ");
  const availableWidth =
    titleSvgViewportWidth - titleSvgLeftInset - titleSvgRightInset;
  const measuredTextWidth = measuredTitleTextWidth(
    displayTitle,
    titleSvgMaximumFontSize,
  );
  const fontSize =
    measuredTextWidth > availableWidth && measuredTextWidth > 0
      ? (titleSvgMaximumFontSize * availableWidth) / measuredTextWidth
      : titleSvgMaximumFontSize;
  const attributes =
    'font-family="' +
    titleSvgFontFamily +
    '" font-size="' +
    fontSize +
    '" font-weight="700" text-anchor="start" dominant-baseline="central"';
  const text = svgText(
    displayTitle,
    titleSvgLeftInset,
    titleSvgViewportHeight / 2,
    palettes[appearance].text,
    attributes,
  );
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    titleSvgViewportWidth +
    '" height="' +
    titleSvgViewportHeight +
    '" viewBox="0 0 ' +
    titleSvgViewportWidth +
    " " +
    titleSvgViewportHeight +
    '" preserveAspectRatio="xMidYMid meet">' +
    text +
    "</svg>";
  return (
    "![" +
    escapeMarkdown(displayTitle) +
    "](data:image/svg+xml;base64," +
    Buffer.from(svg).toString("base64") +
    "?raycast-width=" +
    titleSvgViewportWidth +
    "&raycast-height=" +
    titleSvgViewportHeight +
    ")"
  );
}

export function renderDetailPresentation(data: DetailPresentation): string {
  const sections: string[] = [
    titleSvgMarkdown(data.title, data.appearance),
    data.coverMarkdown,
  ];
  const colors = palettes[data.appearance];
  const stats = statistics(data.playStats);
  const achievements = achievementCard(
    data,
    colors,
    stats.length ? achievementWidth : panelWidth,
  );
  const paired = !!achievements && stats.length > 0;
  const statsWidth = paired
    ? panelWidth - achievementWidth - cardGap
    : panelWidth;
  const play = stats.length
    ? statisticsCard(stats, statsWidth, colors, achievements?.card.height)
    : undefined;
  if (achievements || play) {
    const height = Math.max(achievements?.card.height ?? 0, play?.height ?? 0);
    const cards = achievements
      ? frame(
          achievements.card,
          0,
          paired ? achievementWidth : panelWidth,
          height,
          colors,
        )
      : "";
    const playOffset = paired && play ? (height - play.height) / 2 : 0;
    const plays = play
      ? frame(
          playOffset
            ? {
                ...play,
                body: `<g transform="translate(0 ${playOffset})">${play.body}</g>`,
              }
            : play,
          paired ? achievementWidth + cardGap : 0,
          statsWidth,
          height,
          colors,
          paired && stats.length === 2,
        )
      : "";
    const alt = [
      achievements?.alt,
      play?.title,
      ...stats.map(({ label, values }) => `${label}: ${values.join(" ")}`),
    ]
      .filter(Boolean)
      .join("; ");
    sections.push(panel(alt, height, cards + plays, colors));
    if (achievements?.fallback) sections.push(achievements.fallback);
  }

  const info: Row[] = [];
  const meta = data.meta;
  if (numberAvailable(meta?.rating) && meta.rating > 0 && meta.rating <= 100)
    info.push({
      label: "IGDB Rating",
      value: `${meta.rating} / 100`,
      icon: "rating",
    });
  const year =
    typeof meta?.release_year === "string" &&
    /^\d{4}$/.test(meta.release_year.trim())
      ? Number(meta.release_year.trim())
      : meta?.release_year;
  if (
    typeof year === "number" &&
    Number.isInteger(year) &&
    year >= 1900 &&
    year <= new Date().getFullYear() + 1
  )
    info.push({ label: "Release Year", value: String(year), icon: "calendar" });
  if (available(meta?.developer))
    info.push({ label: "Developer", value: meta.developer, icon: "developer" });
  if (available(meta?.publisher))
    info.push({ label: "Publisher", value: meta.publisher, icon: "publisher" });
  const genres = meta?.genres?.filter(available) ?? [];
  if (genres.length)
    info.push({
      label: "Genres",
      value: genres.join(", "),
      tags: genres,
      icon: "genres",
    });
  if (info.length)
    sections.push(section("Game Information", "info", info, colors));
  const technical: Row[] = [];
  if (available(data.system))
    technical.push({ label: "System", value: data.system, icon: "system" });
  if (available(data.core))
    technical.push({ label: "Core", value: data.core, icon: "core" });
  if (available(data.format))
    technical.push({ label: "Format", value: data.format, icon: "format" });
  if (available(data.location))
    technical.push({
      label: "Location",
      value: data.location,
      icon: "location",
    });
  if (available(data.fullPath))
    technical.push({ label: "Full Path", value: data.fullPath, icon: "path" });
  if (technical.length)
    sections.push(
      section("Technical Information", "system", technical, colors),
    );
  if (sections.length > 2 && data.coverMarkdown) sections.splice(2, 0, "<br/>");
  return sections.filter(Boolean).join("\n\n");
}
