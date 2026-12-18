/**
 * Card-style usage panel, drawn as an SVG for the List detail pane.
 *
 * Raycast's detail metadata can only show plain label/value rows, so the
 * quota bars there were ASCII (▰▱). This module turns the same rows into a
 * card — account + plan badge header, rounded progress bars, right-aligned
 * percentages and reset countdowns — and draws it as an SVG the detail pane
 * shows as a markdown image.
 *
 * Pure — no @raycast/api — so it runs under `node --test`.
 */

import { accountIdentity } from "./format.ts";
import type { AgentId } from "./types.ts";

export type PercentageMode = "remaining" | "used";

/** One flattened `List.Item.Detail.Metadata` entry. */
export type MetadataEntry = { kind: "label"; title: string; text: string; tone?: ValueTone } | { kind: "separator" };

/** Colour of a plain value, from the Label text colour (red → critical, orange/yellow → warning). */
export type ValueTone = "critical" | "warning";

export interface UsageCardRow {
  /** Analytics groups are opt-in on the overview. */
  group?: string;
  series?: number[];
  share?: number;
  label: string;
  /** Right-hand text: "98%", "$4.20 / $10.00", "Claude Max"… */
  value: string;
  /** Present for quota rows. `fill` is the drawn fraction (0–100); `remaining` picks the color. */
  bar?: { fill: number; remaining: number };
  /** Muted trailing text on bar rows, e.g. the reset countdown. */
  meta?: string;
  /** Colours a plain value, e.g. limit resets about to expire. */
  tone?: ValueTone;
}

export interface UsageCard {
  agentId?: AgentId;
  title?: string;
  /** Muted header line, e.g. the account email. */
  account?: string;
  /** Pill on the header's right, e.g. the plan. */
  badge?: string;
  /** Muted text beside the title: when the numbers are from, e.g. "Last updated 5:02 PM". */
  updated?: string;
  sections: UsageCardRow[][];
  /** Whether bars show quota left or used; names the quota heading. */
  mode?: PercentageMode;
  /** Shown in the box instead of metrics, e.g. how to connect an agent. `code` spans are set in monospace. */
  notice?: { message: string; hint?: string };
}

export interface CardTheme {
  appearance: "light" | "dark";
}

const ACCOUNT_TITLES = new Set(["account", "email", "username"]);
const BADGE_TITLES = new Set(["plan", "tier"]);
const RESET_TITLES = /^(resets?|resets in|renews|renews in|quota reset)$/i;
const BAR_CHARS = /[▰▱]/g;

/**
 * Providers label their detail rows in Title Case (Raycast metadata style); cards use sentence
 * case. Model and product names (Gemini Flash, Auto, API) aren't in the map and stay as they are.
 */
const CARD_LABELS: Record<string, string> = {
  "Limit Resets": "Limit resets",
  "Last 7 Days": "Last 7 days",
  "Last 30 Days": "Last 30 days",
  "Extra Usage": "Extra usage",
  "Extra Usage Balance": "Extra usage balance",
  "Included Usage": "Included usage",
  "Included Balance": "Included balance",
  "Request Usage": "Request usage",
  "Personal On-demand": "Personal on-demand",
  "Credits Remaining": "Credits remaining",
  "Credits Used": "Credits used",
  "Credit Balance": "Credit balance",
  "Purchased Credits": "Purchased credits",
  "Key Limit": "Key limit",
  "Loaded Models": "Loaded models",
  "Model Memory": "Model memory",
  "Rolling Limit": "Rolling",
  "Weekly Limit": "Weekly",
  "Monthly Limit": "Monthly",
  "Daily Quota": "Daily",
  "Weekly Quota": "Weekly",
};

/** A row label as a card or menu shows it. */
export function displayLabel(label: string): string {
  return CARD_LABELS[label] ?? label;
}

/** Reset text that says nothing; dropped rather than shown. */
const EMPTY_META = new Set(["", "unknown", "—", "-", "n/a"]);
/** Bar labels that only name the display mode; the preceding row's value names the quota instead. */
const MODE_LABELS = /^(remaining|used)$/i;

/**
 * Builds a card from a provider's detail rows. Account/Plan become the header,
 * ASCII-bar rows become progress bars, and a "Resets In"-style row directly
 * after a bar is folded into that bar's trailing text.
 */
export function buildUsageCard(
  entries: MetadataEntry[],
  mode: PercentageMode,
  header: Pick<UsageCard, "title"> = {},
): UsageCard {
  const card: UsageCard = { ...header, mode, sections: [[]] };
  const current = (): UsageCardRow[] => card.sections[card.sections.length - 1];

  for (const entry of entries) {
    if (entry.kind === "separator") {
      if (current().length > 0) card.sections.push([]);
      continue;
    }

    const title = entry.title.trim();
    const text = entry.text.trim();
    const key = title.toLowerCase();

    if (key === "organization") continue;
    if (ACCOUNT_TITLES.has(key)) {
      // A provider can emit multiple identity rows. An email wins regardless of order.
      const value = text.split(" · ", 1)[0];
      const identity = accountIdentity(value, key === "email" ? undefined : value);
      if (identity && (!card.account || accountIdentity(identity))) card.account = identity;
      continue;
    }
    if (BADGE_TITLES.has(key) && !card.badge && text) {
      card.badge = text;
      continue;
    }

    const rows = current();
    const previous = rows[rows.length - 1];
    // "Limit Resets Expires" is the countdown to the soonest expiring reset; it sits in the reset column.
    if (title === "Limit Resets Expires") {
      if (previous?.label === "Limit Resets" && previous.meta === undefined) previous.meta = text;
      continue;
    }
    if (
      previous?.bar &&
      previous.meta === undefined &&
      (RESET_TITLES.test(title) || (title !== "Limit Resets" && title === `${previous.label} Resets`))
    ) {
      previous.meta = EMPTY_META.has(text.toLowerCase()) ? "" : text;
      continue;
    }

    const row = parseRow(title, text, mode);
    if (entry.tone) row.tone = entry.tone;
    // "Secondary Model: Gemini Flash" + "Remaining: ▰▰▱ 80%" → "Gemini Flash: ▰▰▱ 80%".
    if (row.bar && MODE_LABELS.test(row.label) && previous && !previous.bar && previous.value) {
      rows[rows.length - 1] = { ...row, label: previous.value };
      continue;
    }
    rows.push(row);
  }

  card.sections = card.sections.filter((section) => section.length > 0);
  for (const row of card.sections.flat()) {
    if (row.meta === "") delete row.meta;
  }
  return card;
}

function parseRow(label: string, text: string, mode: PercentageMode): UsageCardRow {
  const barChars = text.match(BAR_CHARS);
  if (!barChars) return { label, value: text };

  const rest = text.replace(BAR_CHARS, "").trim();
  const percentMatch = rest.match(/(\d+(?:\.\d+)?)\s*%/);
  const filled = barChars.filter((char) => char === "▰").length;
  const fill = percentMatch ? Number(percentMatch[1]) : (filled / barChars.length) * 100;
  const clamped = Math.max(0, Math.min(100, fill));
  const value = rest
    .replace(/\s*\b(remaining|used)\b/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return {
    // Keep the quota name independent of the percentage preference.
    label: MODE_LABELS.test(label) ? label : label.replace(/\s+(remaining|used)$/i, ""),
    value: value || `${Math.round(clamped)}%`,
    bar: { fill: clamped, remaining: mode === "used" ? 100 - clamped : clamped },
  };
}

/** Provider setup text for the card: quoted commands become `code`, and settings are Preferences. */
export function setupNoticeText(message: string): string {
  return (
    message
      // The header already says "Not connected", so drop an opening "X is not configured." sentence.
      .replace(/^[^.]*\b(?:not configured|not found)\.\s+(?=\S)/i, "")
      .replace(/'([a-z][\w -]*)'/g, "`$1`")
      .replace(/\s*\(Cmd\+,\)/g, "")
      .replace(/extension settings|extension preferences/g, "Preferences")
  );
}

// ── Drawing ────────────────────────────────────────────────────────────────

export const CARD_WIDTH = 440;

const FONT = "Geist, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const INSET = 16;
/** Header above a box: nearly flush with the box edges, so it reads as the box's label. */
const HEADER_INSET = 4;
// Spacing: a 4px grid. Rows are 22px; groups are separated by more space than their parts, so an agent's
// header binds to its own box (12) and agents stand apart (20), with accounts of one agent in between (16).
const BODY_PADDING = 10;
const ROW_HEIGHT = 24;
/** Text baseline within a 22px row: optically centred on the bar. */
const ROW_BASELINE = 16;
/** The header starts flush with the image top (Raycast already pads the pane), so it gives up 8px that
 * the gaps between cards take back: the space from one box to the next title is unchanged. */
const HEADER_TOP = 11;
/** Plan pill: 18px tall. */
const BADGE_HEIGHT = 18;
/** The pill's top sits 12.5px above the line's baseline, centring it on the email's middle (between its
 * cap and x-height centres) rather than on its baseline; the pill's own text drops 0.75px to stay centred. */
const BADGE_ASCENT = 12.5;
const BADGE_TEXT_DROP = 0.75;
const BADGE_TOP = 1;
const AGENT_GAP = 28;
const ACCOUNT_GAP = 24;
/** Section heading: hairline, then the title closer to its rows than to the line above. */
const HEADING_HEIGHT = 40;
/** The quota heading opens the box, so it has no hairline; its rows follow as closely as under other headings. */
const TOP_HEADING_HEIGHT = 25;
const BAR_HEIGHT = 6;
const COLUMN_GAP = 10;
/** Even gutter between the label, bar, percentage and reset columns. */
const GRID_GAP = 16;
const META_WIDTH = 80;
const LABEL_WIDTH = 102;
const TOKEN_HEIGHT = 56;
/** Setup notice: wrapped body lines, then a muted hint after a little more space. */
const NOTICE_PADDING = 14;
const NOTICE_LEADING = 20;
const NOTICE_HINT_GAP = 6;
/** `measure` is deliberately generous for one-line fits; running prose in the embedded Geist is ~20% narrower. */
const PROSE_WIDTH = 0.82;
const CODE_FONT = "'SF Mono', ui-monospace, Menlo, monospace";
// Type scale: one family (Geist), two sizes and two weights; tabular figures keep numbers aligned. Hierarchy comes
// from weight and colour, not size.
// 13 is the body (titles, labels, values); 12 is secondary (account, plan, reset times, captions).
const BODY_SIZE = 13;
const SMALL_SIZE = 12;
const TITLE_SIZE = BODY_SIZE;
/** Space between an agent's name and its update time. */
const UPDATED_GAP = 6;
const BADGE_SIZE = SMALL_SIZE;
const REGULAR = 400;
const STRONG = 600;

const PALETTES = {
  dark: {
    text: "#EDEDED",
    label: "#C9C9C9",
    muted: "#A1A1A1",
    surface: "#FFFFFF",
    // The box is a translucent tint, like Raycast's own surfaces, so the window's vibrancy shows through.
    fill: "#FFFFFF",
    fillOpacity: 0.04,
    border: "#FFFFFF",
    borderOpacity: 0.1,
    divider: 0.12,
    track: 0.18,
    normal: "#9098F8",
    warning: "#EDB665",
    critical: "#FA858A",
  },
  light: {
    text: "#171717",
    label: "#424242",
    muted: "#646464",
    surface: "#000000",
    fill: "#000000",
    fillOpacity: 0.03,
    border: "#000000",
    borderOpacity: 0.09,
    divider: 0.11,
    track: 0.1,
    normal: "#626BD4",
    warning: "#985600",
    critical: "#BB343F",
  },
};

type Palette = (typeof PALETTES)[CardTheme["appearance"]];

export function quotaColor(remaining: number, appearance: CardTheme["appearance"]): string {
  const palette = PALETTES[appearance];
  if (remaining <= 20) return palette.critical;
  if (remaining <= 50) return palette.warning;
  return palette.normal;
}

// Estimate text width conservatively across Geist and system fallbacks. A long account can move below the title without
// shrinking the type or displacing the plan.
function measure(value: string, size: number): number {
  let units = 0;
  for (const c of value) {
    if (/[ilI., ']/.test(c)) units += 0.31;
    else if (/[MWmw@%]/.test(c) || c.charCodeAt(0) > 255) units += 1;
    else if (/[A-Z]/.test(c)) units += 0.74;
    else units += 0.6;
  }
  return Math.ceil(units * size);
}

function fitWidth(value: string, width: number, size: number): string {
  if (measure(value, size) <= width) return value;
  const chars = Array.from(value);
  let used = size;
  for (const [i, c] of chars.entries()) {
    used += measure(c, size);
    if (used > width) return chars.slice(0, i).join("").trimEnd() + "…";
  }
  return value;
}

type Line =
  | { kind: "heading"; title: string; top?: boolean }
  | { kind: "tokens"; rows: UsageCardRow[] }
  | { kind: "row"; row: UsageCardRow; stacked: boolean };

// Only group adjacent token totals. A custom order or a hidden metric must
// still read in exactly the sequence chosen in Choose Metrics.
function layoutLines(card: UsageCard, width: number): Line[] {
  const contentWidth = width - INSET * 2;
  const tokenColumnWidth = width / 3 - INSET * 2;
  const lines: Line[] = [];
  let group: string | undefined;
  // The quota bars at the top get a heading like the sections below: what the bars show, and the reset column.
  const quota = card.sections[0]?.filter((row) => !row.group);
  if (quota?.length && !card.sections[0][0].group && quota.some((row) => row.bar)) {
    const timed = quota.some((row) => row.bar && row.meta);
    const title = `Quota ${card.mode ?? "remaining"}`;
    lines.push({ kind: "heading", title: timed ? `${title} · Resets in` : title, top: true });
  }
  for (const section of card.sections) {
    for (let i = 0; i < section.length; i++) {
      const row = section[i];
      if (row.group && row.group !== group) {
        // Pace rows put the time until empty in the reset column; name that column in the heading.
        const timed = row.group === "Usage pace" && section.some((r) => r.group === row.group && r.meta);
        lines.push({ kind: "heading", title: timed ? `${row.group} · Empty in` : row.group });
      }
      group = row.group;
      if (row.label === "Limit Resets") {
        // Resets get their own heading, so the count isn't read as a quota and its countdown (to the soonest
        // expiry) isn't read as a reset time.
        const title = row.meta ? "Limit resets · Expires in" : "Limit resets";
        lines.push({ kind: "heading", title, top: lines.length === 0 });
        lines.push({ kind: "row", row, stacked: false });
        continue;
      }
      const tokens = section.slice(i, i + 3);
      if (
        tokens.length === 3 &&
        tokens.every(
          (r) =>
            !r.bar &&
            !r.series &&
            r.share === undefined &&
            r.group === group &&
            r.value.endsWith(" tokens") &&
            measure(r.value, 13) < tokenColumnWidth &&
            measure(r.label, 12) < tokenColumnWidth,
        )
      ) {
        lines.push({ kind: "tokens", rows: tokens });
        i += 2;
        continue;
      }
      const stacked =
        !row.bar && measure(row.label, BODY_SIZE) + measure(row.value, BODY_SIZE) + COLUMN_GAP > contentWidth;
      lines.push({ kind: "row", row, stacked });
    }
  }
  return lines;
}

/**
 * Header above each box: the agent name, and the account on its own line beneath with the plan pill on its
 * right, so every account starts at the same x and the plan reads as part of the account.
 */
function layoutCard(card: UsageCard, width: number) {
  const right = width - HEADER_INSET;
  const badge = fitWidth(card.badge ?? "", 154, BADGE_SIZE);
  const badgeWidth = badge ? measure(badge, BADGE_SIZE) + 14 : 0;
  const besideBadge = right - HEADER_INSET - (badgeWidth ? badgeWidth + COLUMN_GAP : 0);
  // The plan pill shares the account's line; with no account it falls back to the title's.
  const updated = card.title ? fitWidth(card.updated ?? "", 170, SMALL_SIZE) : "";
  const updatedWidth = updated ? measure(updated, SMALL_SIZE) + UPDATED_GAP : 0;
  const title = fitWidth(
    card.title ?? "",
    (card.account ? right - HEADER_INSET : besideBadge) - updatedWidth,
    TITLE_SIZE,
  );
  const account = fitWidth(card.account ?? "", besideBadge, SMALL_SIZE);
  // A pill on the first line needs room above it; otherwise the header starts flush with the image top.
  const firstBaseline = badge && !(title && account) ? Math.ceil(BADGE_TOP + BADGE_ASCENT) : HEADER_TOP;
  const accountBaseline = title && account ? firstBaseline + 18 : firstBaseline;
  // The box starts 12px below the last header baseline, which leaves 6.5px under the pill.
  const headerHeight = title || account || badge ? accountBaseline + 12 : 0;
  const lines = layoutLines(card, width);
  const notice = card.notice && {
    lines: wrapNotice(card.notice.message, width - INSET * 2),
    hint: card.notice.hint && fitWidth(card.notice.hint, width - INSET * 2, SMALL_SIZE),
  };
  const bodyHeight = notice
    ? NOTICE_PADDING * 2 +
      notice.lines.length * NOTICE_LEADING +
      (notice.hint ? NOTICE_HINT_GAP + NOTICE_LEADING : 0) -
      4
    : lines.length
      ? BODY_PADDING * 2 + lines.reduce((sum, line) => sum + lineHeight(line), 0)
      : 0;
  const height = headerHeight + bodyHeight || 16;
  return {
    title,
    updated,
    badge,
    badgeWidth,
    account,
    firstBaseline,
    accountBaseline,
    headerHeight,
    lines,
    notice,
    bodyHeight,
    height,
  };
}

type NoticeWord = { text: string; code: boolean };

/** Word-wraps a notice; `code` spans never break and are measured as monospace. */
function wrapNotice(message: string, width: number): NoticeWord[][] {
  const words: NoticeWord[] = message.split(/(`[^`]+`)/).flatMap((part): NoticeWord[] =>
    part.startsWith("`") && part.endsWith("`") && part.length > 1
      ? [{ text: part.slice(1, -1), code: true }]
      : part
          .split(/\s+/)
          .filter(Boolean)
          .map((text) => ({ text, code: false })),
  );
  const wordWidth = (word: NoticeWord) =>
    word.code ? Math.ceil(word.text.length * 0.62 * SMALL_SIZE) : measure(word.text, BODY_SIZE) * PROSE_WIDTH;
  const space = measure(" ", BODY_SIZE) * PROSE_WIDTH;
  const lines: NoticeWord[][] = [];
  let line: NoticeWord[] = [];
  let used = 0;
  for (const word of words) {
    const w = wordWidth(word);
    if (line.length && used + space + w > width) {
      lines.push(line);
      line = [];
      used = 0;
    }
    used += (line.length ? space : 0) + w;
    line.push(word);
  }
  if (line.length) lines.push(line);
  return lines;
}

function renderNoticeLine(words: NoticeWord[], x: number, baseline: number, p: Palette): string {
  const spans = words.map((word, i) => {
    // Punctuation glued to a command ("`muse login`,") stays plain text after it.
    const lead = i > 0 && !/^[,.;:)]/.test(word.text) ? " " : "";
    const body = escapeXml(word.text);
    return word.code
      ? `${lead}<tspan font-family="${CODE_FONT}" font-size="${SMALL_SIZE}" fill="${p.text}">${body}</tspan>`
      : `${lead}${body}`;
  });
  return `<text x="${x}" y="${baseline}" font-size="${BODY_SIZE}" fill="${p.label}" xml:space="preserve">${spans.join("")}</text>`;
}

function lineHeight(line: Line): number {
  if (line.kind === "heading") return line.top ? TOP_HEADING_HEIGHT : HEADING_HEIGHT;
  if (line.kind === "tokens") return TOKEN_HEIGHT;
  if (line.row.series) return 76;
  if (line.row.share != null) return 32;
  return line.stacked ? 44 : ROW_HEIGHT;
}

/** Compute column positions once, across all visible accounts and metrics. */
function layoutGrid(cards: readonly UsageCard[], width: number) {
  // Keep accounts together even when an inactive account sorts below other agents.
  const byAgent = new Map<AgentId | number, UsageCard[]>();
  cards.forEach((card, index) => {
    const key = card.agentId ?? index;
    const accounts = byAgent.get(key);
    if (accounts) accounts.push(card);
    else byAgent.set(key, [card]);
  });
  const groups = Array.from(byAgent.values(), (accounts) => accounts.map((card) => layoutCard(card, width)));
  const bars = cards.flatMap((card) => card.sections.flat()).filter((row) => row.bar);
  const height =
    groups.flat().reduce((sum, layout) => sum + layout.height, 0) +
    Math.max(0, groups.length - 1) * AGENT_GAP +
    groups.reduce((sum, accounts) => sum + Math.max(0, accounts.length - 1) * ACCOUNT_GAP, 0);
  const valueRight = width - INSET - META_WIDTH - GRID_GAP;
  const valueWidth = Math.max(40, ...bars.map((row) => measure(row.value, BODY_SIZE)));
  const barRight = valueRight - Math.min(108, valueWidth) - GRID_GAP;
  const labelWidth = Math.max(LABEL_WIDTH, ...bars.map((row) => measure(row.label, BODY_SIZE)));
  const barX = Math.min(INSET + labelWidth + GRID_GAP, barRight - 76);
  return { groups, height, width, valueRight, barRight, barX };
}

export function getCardHeight(card: UsageCard, width = CARD_WIDTH): number {
  return layoutGrid([card], width).height;
}

export function renderUsageCardSvg(
  input: UsageCard | UsageCard[],
  theme: CardTheme,
): { svg: string; width: number; height: number } {
  const cards = Array.isArray(input) ? input : [input];
  const grid = layoutGrid(cards, CARD_WIDTH);
  const { groups, width, height } = grid;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}" style="font-variant-numeric:tabular-nums">`,
  ];
  let top = 0;
  for (const [index, group] of groups.entries()) {
    if (index) top += AGENT_GAP;
    for (const [accountIndex, layout] of group.entries()) {
      if (accountIndex) top += ACCOUNT_GAP;
      parts.push(`<g transform="translate(0 ${top})">`, ...renderBand(layout, grid, theme), "</g>");
      top += layout.height;
    }
  }
  parts.push("</svg>");
  return { svg: parts.join("\n"), width, height };
}

function renderBand(
  layout: ReturnType<typeof layoutCard>,
  grid: ReturnType<typeof layoutGrid>,
  theme: CardTheme,
): string[] {
  const { width, valueRight, barRight, barX } = grid;
  const right = width - INSET;
  const {
    title,
    updated,
    badge,
    badgeWidth,
    account,
    firstBaseline,
    accountBaseline,
    headerHeight,
    lines,
    notice,
    bodyHeight,
  } = layout;
  const p = PALETTES[theme.appearance];
  const parts: string[] = [];
  const titleBaseline = firstBaseline;
  const headerRight = width - HEADER_INSET;
  if (title) parts.push(text(HEADER_INSET, titleBaseline, title, { size: TITLE_SIZE, weight: STRONG, fill: p.text }));
  if (title && updated) {
    // Same line as the name, muted: a tspan follows the bold title wherever its glyphs end.
    parts.push(
      `<text x="${HEADER_INSET}" y="${titleBaseline}" font-size="${TITLE_SIZE}" font-weight="${STRONG}" fill="none">${escapeXml(title)}<tspan dx="${UPDATED_GAP}" font-size="${SMALL_SIZE}" font-weight="${REGULAR}" fill="${p.muted}">${escapeXml(updated)}</tspan></text>`,
    );
  }
  if (account) {
    // As the only header line the account leads, so it takes the label colour rather than muted.
    const fill = title ? p.muted : p.label;
    parts.push(text(HEADER_INSET, accountBaseline, account, { size: SMALL_SIZE, fill }));
  }
  if (badge) {
    // The pill's text shares the account's baseline, so the two read as one line.
    const badgeBaseline = account ? accountBaseline : titleBaseline;
    parts.push(
      `<rect x="${headerRight - badgeWidth}" y="${badgeBaseline - BADGE_ASCENT}" width="${badgeWidth}" height="${BADGE_HEIGHT}" rx="${BADGE_HEIGHT / 2}" fill="none" stroke="${p.surface}" stroke-opacity="${p.divider}"/>`,
      text(headerRight - badgeWidth / 2, badgeBaseline + BADGE_TEXT_DROP, badge, {
        size: BADGE_SIZE,
        fill: p.label,
        anchor: "middle",
      }),
    );
  }
  if (!bodyHeight) return parts;
  parts.push(
    `<rect x="0.5" y="${headerHeight + 0.5}" width="${width - 1}" height="${bodyHeight - 1}" rx="8" fill="${p.fill}" fill-opacity="${p.fillOpacity}" stroke="${p.border}" stroke-opacity="${p.borderOpacity}"/>`,
  );

  if (notice) {
    let baseline = headerHeight + NOTICE_PADDING + 13;
    for (const words of notice.lines) {
      parts.push(renderNoticeLine(words, INSET, baseline, p));
      baseline += NOTICE_LEADING;
    }
    if (notice.hint) {
      parts.push(text(INSET, baseline + NOTICE_HINT_GAP, notice.hint, { size: SMALL_SIZE, fill: p.muted }));
    }
    return parts;
  }

  const barWidth = barRight - barX;
  let y = headerHeight + BODY_PADDING;
  for (const line of lines) {
    if (line.kind === "heading") {
      const [name, ...context] = line.title.split(" · ");
      const scope = context.join(" · ");
      const baseline = line.top ? y + ROW_BASELINE : y + 31;
      if (!line.top) parts.push(divider(y + 8, width, p));
      parts.push(
        text(INSET, baseline, name.charAt(0).toUpperCase() + name.slice(1), {
          size: SMALL_SIZE,
          weight: STRONG,
          fill: p.text,
        }),
      );
      if (scope) parts.push(text(right, baseline, scope, { size: SMALL_SIZE, fill: p.muted, anchor: "end" }));
    } else if (line.kind === "tokens") {
      parts.push(...renderTokens(line.rows, y, width, p));
    } else {
      const { row, stacked } = line;
      const baseline = y + ROW_BASELINE;
      const room = (row.bar ? barX - GRID_GAP : right) - INSET - (row.share != null ? measure(row.value, 13) + 12 : 0);
      const resets = row.label === "Limit Resets";
      const label = resets ? "Remaining" : displayLabel(row.label);
      parts.push(text(INSET, baseline, fitWidth(label, room, BODY_SIZE), { size: BODY_SIZE, fill: p.label }));
      if (row.series) {
        parts.push(
          text(right, baseline, row.value, { size: SMALL_SIZE, fill: p.muted, anchor: "end" }),
          ...renderActivity(row.series, y + 25, right - INSET, p),
        );
      } else if (row.share != null) {
        const w = right - INSET;
        parts.push(
          text(right, baseline, row.value, { size: BODY_SIZE, fill: p.text, anchor: "end" }),
          `<rect x="${INSET}" y="${y + 24}" width="${w}" height="3" rx="1.5" fill="${p.surface}" fill-opacity="${p.track}"/>`,
          `<rect x="${INSET}" y="${y + 24}" width="${(w * row.share).toFixed(2)}" height="3" rx="1.5" fill="${p.normal}"/>`,
        );
      } else if (row.bar) {
        const barY = y + (ROW_HEIGHT - BAR_HEIGHT) / 2;
        const color = quotaColor(row.bar.remaining, theme.appearance);
        parts.push(
          `<rect x="${barX}" y="${barY}" width="${barWidth}" height="${BAR_HEIGHT}" rx="${BAR_HEIGHT / 2}" fill="${p.surface}" fill-opacity="${p.track}"/>`,
        );
        if (row.bar.fill > 0) {
          // Never thinner than the bar is tall, so a nearly empty quota still reads as a rounded pill.
          const fill = Math.max(BAR_HEIGHT, (barWidth * row.bar.fill) / 100);
          parts.push(
            `<rect x="${barX}" y="${barY}" width="${fill.toFixed(1)}" height="${BAR_HEIGHT}" rx="${BAR_HEIGHT / 2}" fill="${color}"/>`,
          );
        }
        // Regular weight by default, so only amber and red values carry emphasis.
        const alert = color !== p.normal;
        parts.push(
          text(valueRight, baseline, fitWidth(row.value, valueRight - barRight, BODY_SIZE), {
            size: BODY_SIZE,
            weight: alert ? STRONG : REGULAR,
            fill: alert ? color : p.text,
            anchor: "end",
          }),
          metaText(right, baseline, row.meta || "—", p),
        );
      } else if (row.label === "Limit Resets" || row.meta) {
        // Same columns and type as a quota row: the count or rate reads like a percentage, and the
        // countdown (reset expiry, time until empty) carries the urgency colour, since it's the time that's urgent.
        const value = resets ? row.value.replace(/ available$/, "") : row.value;
        parts.push(text(valueRight, baseline, value, { size: BODY_SIZE, fill: p.text, anchor: "end" }));
        if (row.meta) parts.push(metaText(right, baseline, row.meta, p, row.tone && p[row.tone]));
      } else {
        const fill = row.tone ? p[row.tone] : stacked ? p.muted : p.text;
        parts.push(
          stacked
            ? text(INSET, baseline + 17, fitWidth(row.value, right - INSET, BODY_SIZE), { size: BODY_SIZE, fill })
            : text(right, baseline, row.value, { size: BODY_SIZE, fill, anchor: "end" }),
        );
      }
    }
    y += lineHeight(line);
  }
  return parts;
}

/** One column per UTC day. The final seven days have a stronger tint. */
function renderActivity(series: number[], top: number, width: number, p: Palette): string[] {
  const max = Math.max(1, ...series);
  const step = width / series.length;
  return series.map((n, index) => {
    const h = n > 0 ? Math.max(3, (44 * n) / max) : 1;
    const x = INSET + index * step;
    return `<rect x="${x.toFixed(2)}" y="${(top + 44 - h).toFixed(2)}" width="${(step - 3).toFixed(2)}" height="${h.toFixed(2)}" rx="2" fill="${n > 0 ? p.normal : p.muted}" fill-opacity="${n === 0 ? 0.35 : index >= series.length - 7 ? 1 : 0.48}"/>`;
  });
}

function metaText(x: number, baseline: number, value: string, p: Palette, fill: string = p.muted): string {
  return text(x, baseline, fitWidth(value, META_WIDTH, 12), { size: SMALL_SIZE, fill, anchor: "end" });
}

function divider(y: number, width: number, p: Palette): string {
  return `<path d="M0 ${y + 0.5}H${width}" stroke="${p.surface}" stroke-opacity="${p.divider}"/>`;
}

function renderTokens(rows: UsageCardRow[], y: number, width: number, p: Palette): string[] {
  const column = width / rows.length;
  // Plain columns: alignment alone groups them, so no fill or dividers between the totals.
  // The two lines sit centred between the divider and the box bottom (~16px each side).
  const parts = [divider(y + 8, width, p)];
  rows.forEach((row, i) => {
    const x = INSET + Math.round(column * i);
    const amount = row.value.replace(/ tokens$/, "");
    parts.push(
      text(x, y + 32, displayLabel(row.label), { size: SMALL_SIZE, fill: p.muted }),
      // One text run, so the unit sits a real space after the amount whatever font renders it.
      `<text x="${x}" y="${y + 50}" font-size="${BODY_SIZE}" fill="${p.text}">${escapeXml(amount)}<tspan font-size="${SMALL_SIZE}" fill="${p.muted}"> tokens</tspan></text>`,
    );
  });
  return parts;
}

function text(
  x: number,
  y: number,
  content: string,
  style: {
    size: number;
    fill: string;
    weight?: number;
    anchor?: "start" | "middle" | "end";
  },
): string {
  const weight = style.weight && style.weight !== REGULAR ? ` font-weight="${style.weight}"` : "";
  const anchor = style.anchor && style.anchor !== "start" ? ` text-anchor="${style.anchor}"` : "";
  return `<text x="${x}" y="${y}" font-size="${style.size}"${weight}${anchor} fill="${style.fill}">${escapeXml(content)}</text>`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
