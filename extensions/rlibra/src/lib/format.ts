import { environment } from "@raycast/api";

import type {
  AccessGuard,
  CommentItem,
  CommentParent,
  CommentReaction,
  Emoji,
  EquippedBadge,
  PostSummary,
  RewardRecord,
} from "./api";
import {
  createEmojiLookup,
  EMPTY_EMOJI_LOOKUP,
  replaceEmojiShortcodes,
  type EmojiLookup,
} from "./emojis";
import { UI } from "./strings";

type AuthorLike = {
  id?: string;
  username?: string;
  is_pro?: boolean;
  level?: number;
  role?: string;
  equipped_badges?: EquippedBadge[];
};

export const PRO_ICON_URL = "https://r2.2libra.com/site/pro.png";

export function postPath(post: Pick<PostSummary, "short_id" | "node">): string {
  const slug = post.node?.slug;
  if (!slug) return "";
  return `/post/${encodeURIComponent(slug)}/${encodeURIComponent(post.short_id)}`;
}

export function postUrl(post: Pick<PostSummary, "short_id" | "node">): string {
  const path = postPath(post);
  return path ? `https://2libra.com${path}` : "https://2libra.com";
}

const COMMENT_PAGE_SIZE = 30;
const CODE_FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

export function commentLocatedFloor(comment: CommentItem): number {
  let current: CommentItem | CommentParent | null | undefined = comment;
  const seen = new Set<object>();

  while (current && !seen.has(current)) {
    seen.add(current);
    if (
      typeof current.located_floor === "number" &&
      current.located_floor >= 0
    ) {
      return current.located_floor;
    }
    if (typeof current.floor === "number" && current.floor >= 0) {
      return current.floor;
    }
    current = current.parent;
  }

  return 0;
}

export function commentFlatFloor(comment: CommentItem): number | undefined {
  if (typeof comment.flat_floor === "number" && comment.flat_floor >= 1) {
    return comment.flat_floor;
  }
  const fallback = commentLocatedFloor(comment);
  return fallback >= 1 ? fallback : undefined;
}

export function commentInteractionPath(
  basePath: string,
  commentId: string,
  locatedFloor: number,
  flatFloor?: number,
): string {
  if (!basePath) return "";

  const params = new URLSearchParams({ commentId });
  const locatedPage = Math.ceil(Math.max(locatedFloor, 1) / COMMENT_PAGE_SIZE);
  const flatPage = Math.ceil(
    Math.max(flatFloor ?? locatedFloor, 1) / COMMENT_PAGE_SIZE,
  );
  if (locatedPage > 1 || flatPage > 1) {
    params.set("p", `${locatedPage}_${flatPage}`);
  }
  return `${basePath}?${params.toString()}`;
}

export function authorRoleTag(role: string | undefined): string | undefined {
  if (role === "admin") return "Admin";
  if (role === "guardian") return "Guardian";
  return undefined;
}

export function authorLabel(
  author: AuthorLike | null | undefined,
  includeLevel = false,
): string {
  if (!author || !author.username) return UI.common.anonymous;
  const parts = [author.username];
  if (includeLevel && typeof author.level === "number") {
    parts.push(`Lv.${author.level}`);
  }
  return parts.join(" · ");
}

export function formatDate(value: string | undefined): string {
  if (!value) return UI.common.unknown;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(UI.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatDateOnly(value: string | undefined): string {
  if (!value) return UI.common.unknown;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatLocalDate(date);
}

export function formatDateTime(value: string | undefined): string {
  if (!value) return UI.common.unknown;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${formatLocalDate(date)} ${padTimePart(date.getHours())}:${padTimePart(date.getMinutes())}`;
}

function padTimePart(value: number): string {
  return String(value).padStart(2, "0");
}

function isSameLocalDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${padTimePart(date.getMonth() + 1)}-${padTimePart(date.getDate())}`;
}

export function formatRelativeTime(
  value: string | undefined,
  now = new Date(),
): string {
  if (!value) return UI.common.unknown;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const diffMilliseconds = now.getTime() - date.getTime();
  if (diffMilliseconds <= 0) {
    return diffMilliseconds <= -86_400_000
      ? formatLocalDate(date)
      : UI.time.justNow;
  }

  const diffSeconds = Math.floor(diffMilliseconds / 1_000);
  if (diffSeconds < 60) return UI.time.secondsAgo;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isSameLocalDay(date, yesterday)) {
    return UI.time.yesterday(
      `${padTimePart(date.getHours())}:${padTimePart(date.getMinutes())}`,
    );
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return UI.time.minutesAgo(Math.max(1, diffMinutes));

  const diffHours = Math.floor(diffSeconds / 3_600);
  if (diffHours < 24) return UI.time.hoursAgo(diffHours);

  const diffDays = Math.floor(diffSeconds / 86_400);
  if (diffDays < 30) return UI.time.daysAgo(diffDays);

  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return UI.time.monthsAgo(diffMonths);

  return formatLocalDate(date);
}

export function postTypeLabel(type: string | undefined): string {
  switch (type) {
    case "default":
    case "normal":
      return UI.format.postTypeNormal;
    case "anonymous":
      return UI.format.postTypeAnonymous;
    case "moment":
      return UI.format.postTypeMoment;
    default:
      return type || UI.common.unknown;
  }
}

export function accessGuardLabel(guard: AccessGuard): string {
  switch (guard.type) {
    case "login":
      return UI.format.accessLogin;
    case "level":
      return typeof guard.level === "number"
        ? UI.format.accessLevel(guard.level)
        : UI.format.accessLevelInsufficient;
    case "attribute":
      return UI.format.accessAttribute;
    case "guardian":
      return UI.format.accessGuardian;
    default:
      return UI.format.accessUnavailable;
  }
}

const EMOJI_SIZE = 20;
const CONTENT_IMAGE_WIDTH = 400;
const MARKDOWN_IMAGE_PATTERN =
  /!\[([^\]]*)\]\(((?!data:)[^)\s]+)(\s+(?:"[^"]*"|'[^']*'))?\)/g;
const SITE_URL = "https://2libra.com";
const MENTION_PATTERN =
  /(^|[\s([{（【「『《，。！？；：、,;:!?>])(@[A-Za-z0-9_-]{3,36})(?![A-Za-z0-9_@-])/g;
const PROTECTED_MARKDOWN_PATTERN =
  /```[\s\S]*?```|~~~[\s\S]*?~~~|`+[^`\n]*`+|!?\[[^\]]*\]\((?:[^()\n]|\([^()\n]*\))*\)|https?:\/\/\S+|<[^>\n]+>/g;

function linkMentions(markdown: string): string {
  const protectedSegments: string[] = [];
  const withPlaceholders = markdown.replace(
    PROTECTED_MARKDOWN_PATTERN,
    (segment) => {
      const index = protectedSegments.push(segment) - 1;
      return `\uE000${index}\uE001`;
    },
  );

  const linked = withPlaceholders.replace(
    MENTION_PATTERN,
    (match, prefix: string, mention: string) => {
      const username = mention.slice(1);
      return `${prefix}[${mention}](${SITE_URL}/user/${encodeURIComponent(username)}/about)`;
    },
  );

  return linked.replace(/\uE000(\d+)\uE001/g, (match, index: string) => {
    return protectedSegments[Number(index)] ?? "";
  });
}

export function renderMention(username: string | undefined): string {
  if (!username || UI.common.anonymousUsernames.includes(username)) {
    return `**@${username || UI.common.anonymous}**`;
  }
  return `[@${username}](${SITE_URL}/user/${encodeURIComponent(username)}/about)`;
}

function appendRaycastImageSize(
  url: string,
  width: number,
  height?: number,
): string {
  const hashIndex = url.indexOf("#");
  const base = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : "";
  if (/[?&]raycast-(?:width|height)=/.test(base)) return url;

  const separator = base.includes("?") ? "&" : "?";
  const heightParam =
    typeof height === "number" ? `&raycast-height=${height}` : "";
  return `${base}${separator}raycast-width=${width}${heightParam}${hash}`;
}

function closeOpenCodeFence(markdown: string): string {
  let openFence: { character: string; length: number } | undefined;

  for (const line of markdown.split(/\r?\n/)) {
    const match = CODE_FENCE_LINE.exec(line);
    if (!match) continue;

    const marker = match[1];
    const info = match[2];
    const character = marker[0];

    if (!openFence) {
      if (character === "`" && info.includes("`")) continue;
      openFence = { character, length: marker.length };
      continue;
    }

    if (
      character === openFence.character &&
      marker.length >= openFence.length &&
      info.trim().length === 0
    ) {
      openFence = undefined;
    }
  }

  if (!openFence) return markdown;
  const separator = markdown.endsWith("\n") ? "" : "\n";
  return `${markdown}${separator}${openFence.character.repeat(openFence.length)}`;
}

export function renderMarkdown(content: string, emojis: Emoji[]): string {
  if (!content) return content;

  const linkedContent = linkMentions(content);
  const emojiLookup = createEmojiLookup(emojis);
  const withEmojis =
    emojis.length === 0
      ? linkedContent
      : replaceEmojiShortcodes(
          linkedContent,
          emojiLookup,
          (emoji, _shortcode, match) => {
            if (!emoji) return match;
            const alt = emoji.name.replace(/[[\]]/g, "");
            const url = appendRaycastImageSize(
              emoji.img_url,
              EMOJI_SIZE,
              EMOJI_SIZE,
            );
            return `![${alt}](${url})`;
          },
        );

  const rendered = withEmojis.replace(
    MARKDOWN_IMAGE_PATTERN,
    (match, alt: string, url: string, title = "") => {
      const sizedUrl = appendRaycastImageSize(url, CONTENT_IMAGE_WIDTH);
      if (sizedUrl === url) return match;
      return `![${alt}](${sizedUrl}${title})`;
    },
  );
  return closeOpenCodeFence(rendered);
}

export function commentReactions(comment: CommentItem) {
  return comment.reactions_summary ?? comment.reactions ?? [];
}

export function commentFloorLabel(floorPath: string | undefined): string {
  return floorPath || "?";
}

export function commentPreview(
  comment: CommentItem,
  emojiLookup: EmojiLookup = EMPTY_EMOJI_LOOKUP,
): string {
  if (comment.is_deleted) return UI.common.deletedComment;

  const text = replaceEmojiShortcodes(
    (comment.content ?? "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, UI.common.image)
      .replace(/[#>*_`~]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
    emojiLookup,
  );

  if (!text) return UI.common.emptyComment;
  return text.length > 90 ? `${text.slice(0, 89)}…` : text;
}

export function commentParentPreview(
  comment: CommentItem,
  emojiLookup: EmojiLookup = EMPTY_EMOJI_LOOKUP,
): string | undefined {
  const parent = comment.parent;
  if (!parent) return undefined;

  const author = parent.author?.username ?? UI.common.anonymous;
  if (parent.is_deleted) return UI.format.parentDeleted(author);

  const text = replaceEmojiShortcodes(
    (parent.content ?? "").replace(/\s+/g, " ").trim(),
    emojiLookup,
  );
  if (!text) return author;
  return UI.format.parentText(
    author,
    text.length > 48 ? `${text.slice(0, 47)}…` : text,
  );
}

export function reactionSummary(
  reactions: CommentReaction[] | undefined,
): string {
  if (!reactions || reactions.length === 0) return UI.common.none;
  return reactions
    .map((reaction) => {
      const count =
        typeof reaction.count === "number" ? ` ${reaction.count}` : "";
      return `${reaction.emoji ?? "•"}${count}`;
    })
    .join(" · ");
}

export function commentReactionSummary(comment: CommentItem): string {
  return reactionSummary(commentReactions(comment));
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const AVATAR_COLORS = [
  "#59c7bb",
  "#2e8c82",
  "#e57373",
  "#f06292",
  "#ba68c8",
  "#9575cd",
  "#7986cb",
  "#64b5f6",
  "#4fc3f7",
  "#4db6ac",
  "#81c784",
  "#ffb74d",
  "#ff8a65",
  "#a1887f",
];

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) => HTML_ESCAPES[character] ?? character,
  );
}

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index++) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function fallbackAvatarUrl(username: string): string {
  const initial = Array.from(username.trim())[0]?.toUpperCase() ?? "?";
  const color =
    AVATAR_COLORS[hashString(username || "anonymous") % AVATAR_COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="${color}"/><text x="12" y="16.5" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="12" font-weight="600" fill="#fff">${escapeHtml(initial)}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function renderAvatar(
  author: { username?: string; is_pro?: boolean } | null | undefined,
  size = 20,
  source?: string,
  showPro = true,
  proSource?: string,
  float?: "left" | "right",
): string {
  if (!author) return "👤";

  const floatStyle =
    float === "left"
      ? "float:left;margin:0 16px 8px 0;"
      : float === "right"
        ? "float:right;margin:0 0 8px 16px;"
        : "";
  const resolvedSource = source || fallbackAvatarUrl(author.username ?? "");
  const avatarStyle = `width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;${floatStyle}`;
  if (!author.is_pro || !showPro) {
    return `<img src="${escapeHtml(resolvedSource)}" width="${size}" height="${size}" alt="" align="absmiddle" style="${avatarStyle}" />`;
  }

  const proSize = Math.max(10, Math.round(size * 0.55));
  const canvasSize = size + Math.max(1, Math.round(size * 0.1));
  const proX = canvasSize - proSize;
  const proY = canvasSize - proSize;
  const pro = proSource
    ? `<image href="${escapeHtml(proSource)}" xlink:href="${escapeHtml(proSource)}" x="${proX}" y="${proY}" width="${proSize}" height="${proSize}" preserveAspectRatio="xMidYMid meet"/>`
    : `<circle cx="${proX + proSize / 2}" cy="${proY + proSize / 2}" r="${proSize / 2}" fill="#111111"/><text x="${proX + proSize / 2}" y="${proY + proSize / 2 + 3}" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="${Math.round(proSize * 0.65)}" font-weight="700" fill="#F5D06F">P</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${canvasSize}" height="${canvasSize}" viewBox="0 0 ${canvasSize} ${canvasSize}"><defs><clipPath id="avatar-circle"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></clipPath></defs><image href="${escapeHtml(resolvedSource)}" xlink:href="${escapeHtml(resolvedSource)}" x="0" y="0" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatar-circle)"/>${pro}</svg>`;
  const avatarSource = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return `<img src="${avatarSource}" width="${canvasSize}" height="${canvasSize}" alt="${escapeHtml(author.username ?? "")} · 2Libra Pro" title="2Libra Pro" align="absmiddle" style="width:${canvasSize}px;height:${canvasSize}px;object-fit:contain;vertical-align:middle;${floatStyle}" />`;
}

function renderInlineIcon(
  url: string,
  size: number,
  alt: string,
  title?: string,
): string {
  const titleAttribute = title ? ` title="${escapeHtml(title)}"` : "";
  return `<img src="${escapeHtml(url)}" width="${size}" height="${size}" alt="${escapeHtml(alt)}"${titleAttribute} align="absmiddle" style="width:${size}px;height:${size}px;object-fit:contain;" />`;
}

function renderAuthorIcons(author: AuthorLike): string {
  const icons: string[] = [];

  for (const equipped of author.equipped_badges ?? []) {
    const badge = equipped.badge;
    const url = badge?.icon_url ?? badge?.icon_url_large;
    if (!url) continue;

    const name = badge?.name ?? UI.common.badge;
    const title = badge?.description ? `${name} · ${badge.description}` : name;
    icons.push(renderInlineIcon(url, 14, name, title));
  }

  return icons.length > 0 ? ` ${icons.join(" ")}` : "";
}

function measureTextWidth(label: string, fontSize: number): number {
  const textWidth = Array.from(label).reduce((width, character) => {
    if (character === "\uFE0F" || character === "\u200D") return width;
    if (
      character === " " ||
      character === "." ||
      character === ":" ||
      character === "|"
    ) {
      return width + 3.5;
    }
    if (character === "#") return width + 6.5;
    if (/[0-9]/.test(character)) return width + 6.2;
    if (/[A-Z]/.test(character)) return width + 6.8;
    if (/[a-z]/.test(character)) return width + 6;
    if (/\p{Extended_Pictographic}/u.test(character)) return width + 12;
    return width + 11;
  }, 0);
  return textWidth * (fontSize / 11);
}

function capsuleWidth(label: string, fontSize: number): number {
  return Math.ceil(measureTextWidth(label, fontSize) + 12);
}

function renderNameImage(
  username: string,
  color: string,
  fontSize = 14,
): string {
  const fontWeight = 600;
  const width = Math.max(
    1,
    Math.ceil(measureTextWidth(username, fontSize) + 8),
  );
  const height = fontSize + 5;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><text x="0" y="${fontSize + 1}" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif" font-size="${fontSize}" font-weight="${fontWeight}" fill="${color}">${escapeHtml(username)}</text></svg>`;
  const source = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return `<img src="${source}" width="${width}" height="${height}" alt="${escapeHtml(username)}" title="${escapeHtml(username)}" align="absmiddle" style="width:${width}px;height:${height}px;object-fit:contain;vertical-align:middle;" />`;
}

export function renderCapsulePill(
  label: string,
  options: {
    align?: "absmiddle" | "right";
    textColor?: string;
    transparent?: boolean;
    fontSize?: number;
    fontWeight?: number;
  } = {},
): string {
  const fontSize = options.fontSize ?? 11;
  const fontWeight = options.fontWeight ?? 600;
  const width = capsuleWidth(label, fontSize);
  const height = fontSize + 7;
  const align = options.align ?? "absmiddle";
  const floatStyle = align === "right" ? "float:right;" : "";
  const capsuleBackground = "#D5D1EA";
  const capsuleTextColor = "#8023FF";
  const background = options.transparent
    ? ""
    : `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${(height - 1) / 2}" fill="${capsuleBackground}"/>`;
  const textColor = options.textColor ?? capsuleTextColor;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${background}<text x="${width / 2}" y="${height - 5.5}" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,'Apple Color Emoji','Segoe UI Emoji',sans-serif" font-size="${fontSize}" font-weight="${fontWeight}" fill="${textColor}">${escapeHtml(label)}</text></svg>`;
  const source = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return `<img src="${source}" width="${width}" height="${height}" alt="${escapeHtml(label)}" align="${align}" style="width:${width}px;height:${height}px;object-fit:contain;${floatStyle}" />`;
}

const TRANSPARENT_IMAGE = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>').toString("base64")}`;

export function renderTagRow(tags: string[]): string {
  const labels = tags
    .map((tag) => tag.trim())
    .filter(Boolean)
    .map((tag) => (tag.startsWith("#") ? tag : `#${tag}`));
  if (labels.length === 0) return "";

  const fontSize = 11;
  const height = 20;
  const gap = 6;
  const backgroundColor =
    environment.appearance === "dark" ? "#3B3B42" : "#ECECF2";
  const textColor = environment.appearance === "dark" ? "#E2E2EA" : "#55555F";
  const widths = labels.map((label) =>
    Math.ceil(measureTextWidth(label, fontSize) + 16),
  );
  const totalWidth =
    widths.reduce((sum, width) => sum + width, 0) +
    gap * Math.max(0, labels.length - 1);
  let x = 0;
  const pills = labels
    .map((label, index) => {
      const width = widths[index];
      const pill = `<rect x="${x}" y="0" width="${width}" height="${height}" rx="${height / 2}" fill="${backgroundColor}"/><text x="${x + width / 2}" y="14.5" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif" font-size="${fontSize}" font-weight="500" fill="${textColor}">${escapeHtml(label)}</text>`;
      x += width + gap;
      return pill;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${height}" viewBox="0 0 ${totalWidth} ${height}">${pills}</svg>`;
  const source = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const tagImage = `<img src="${source}" width="${totalWidth}" height="${height}" alt="${escapeHtml(labels.join(" "))}" title="${escapeHtml(labels.join(" "))}" align="right" style="float:right;width:${totalWidth}px;height:${height}px;object-fit:contain;" />`;
  const spacer = `<img src="${TRANSPARENT_IMAGE}" width="1" height="${height}" alt="" align="absmiddle" style="width:1px;height:${height}px;opacity:0;" />`;
  return `${tagImage}${spacer}`;
}

export function renderAuthorMarkdown(
  author: AuthorLike | null | undefined,
  options: {
    includeLevel?: boolean;
    tags?: string[];
    showIcons?: boolean;
    nameSize?: number;
  } = {},
): string {
  if (!author || !author.username) return `**${UI.common.anonymous}**`;

  const icons = options.showIcons === false ? "" : renderAuthorIcons(author);
  const showPro = Boolean(author.is_pro && options.showIcons !== false);
  const proNameColor =
    environment.appearance === "dark" ? "#FFD166" : "#CF9620";
  const name = showPro
    ? renderNameImage(author.username, proNameColor, options.nameSize)
    : options.nameSize
      ? renderNameImage(
          author.username,
          environment.appearance === "dark" ? "#F2F2F7" : "#1D1D1F",
          options.nameSize,
        )
      : `**${author.username}**`;
  const parts = [`${name}${icons}`];
  const identityLabels = [
    ...(options.tags ?? []),
    ...(options.includeLevel && typeof author.level === "number"
      ? [`Lv.${author.level}`]
      : []),
  ];
  if (identityLabels.length > 0) {
    return `${parts[0]} ｜ ${renderCapsulePill(identityLabels.join(" | "))}`;
  }

  return parts.join(" ");
}

export function commentRoleTags(
  comment: CommentItem,
  postAuthorId?: string,
): string[] {
  const author = comment.author;
  if (!author || comment.is_deleted || comment.alias_id) return [];

  const tags: string[] = [];
  if (postAuthorId && author.id === postAuthorId) tags.push("OP");

  const roleTag = authorRoleTag(author.role);
  if (roleTag) tags.push(roleTag);

  return tags;
}

export function renderReactionPills(
  reactions: CommentReaction[] | null | undefined,
): string {
  if (!reactions?.length) return "";

  return reactions
    .map((reaction) => {
      const emoji = reaction.emoji ?? "•";
      const count =
        typeof reaction.count === "number" ? ` ${reaction.count}` : "";
      return `\`${emoji}${count}\``;
    })
    .join(" ");
}

export function renderReactionBar(
  reactions: CommentReaction[] | null | undefined,
): string {
  return renderReactionPills(reactions);
}

export function renderRewardBar(
  rewards: RewardRecord[] | null | undefined,
  avatarSources: Record<string, string>,
  now = new Date(),
): string {
  const visibleRewards = (rewards ?? []).filter(
    (reward) => reward && (reward.user || typeof reward.amount === "number"),
  );
  if (visibleRewards.length === 0) return "";

  const total = visibleRewards.reduce(
    (sum, reward) =>
      sum + (typeof reward.amount === "number" ? reward.amount : 0),
    0,
  );
  const amount =
    total > 0 ? new Intl.NumberFormat(UI.locale).format(total) : "";
  const amountWidth = Array.from(amount).reduce((width, character) => {
    return width + (character === "," ? 3 : 7);
  }, 0);
  const textWidth = amount ? amountWidth : 0;
  const shownRewards = visibleRewards.slice(0, 20);
  const avatarSize = 18;
  const avatarStep = 12;
  const avatarsWidth =
    avatarSize + Math.max(0, shownRewards.length - 1) * avatarStep;
  const paddingLeft = 3;
  const paddingRight = 7;
  const gap = 4;
  const textGap = amount ? gap : 0;
  const width = Math.max(
    amount ? 48 : 28,
    paddingLeft + avatarsWidth + textGap + textWidth + paddingRight,
  );
  const textX = paddingLeft + avatarsWidth + textGap;

  const avatars = shownRewards
    .map((reward, index) => {
      const author = reward.user ?? { username: UI.common.anonymous };
      const avatarUrl = author.avatar_url;
      const source =
        (avatarUrl ? avatarSources[avatarUrl] : undefined) ??
        fallbackAvatarUrl(author.username ?? "");
      const x = paddingLeft + index * avatarStep;
      return `<circle cx="${x + avatarSize / 2}" cy="11" r="9.5" fill="#ffffff" fill-opacity="0.9"/><image href="${escapeHtml(source)}" xlink:href="${escapeHtml(source)}" x="${x}" y="2" width="${avatarSize}" height="${avatarSize}" preserveAspectRatio="xMidYMid slice"/>`;
    })
    .join("");

  const rewardTitle = visibleRewards
    .map((reward) => {
      const username = reward.user?.username ?? UI.common.anonymous;
      const details = [
        `@${username}`,
        typeof reward.amount === "number"
          ? `+${UI.common.coins(reward.amount)}`
          : undefined,
        reward.created_at
          ? formatRelativeTime(reward.created_at, now)
          : undefined,
      ].filter((value): value is string => Boolean(value));
      return details.join(" · ");
    })
    .join("; ");

  const rewardBackground =
    environment.appearance === "dark" ? "#123B32" : "#A8EDD1";
  const rewardTextColor =
    environment.appearance === "dark" ? "#00D290" : "#006B4A";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="22" viewBox="0 0 ${width} 22"><rect x="0.5" y="0.5" width="${width - 1}" height="21" rx="10.5" fill="${rewardBackground}"/>${avatars}${amount ? `<text x="${textX}" y="15" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="12" font-weight="600" fill="${rewardTextColor}">${escapeHtml(amount)}</text>` : ""}</svg>`;
  const source = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const alt = amount || UI.interactions.reward;
  return `\u200B<img src="${source}" width="${width}" height="22" alt="${escapeHtml(alt)}" title="${escapeHtml(rewardTitle)}" align="absmiddle" style="display:inline-block;width:${width}px;height:22px;object-fit:contain;vertical-align:middle;" />`;
}
