import type {
  AccessGuard,
  CommentItem,
  CommentParent,
  CommentReaction,
  Emoji,
  EquippedBadge,
  PostSummary,
} from "./api";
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

export function postTypeLabel(type: string | undefined): string {
  switch (type) {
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

export function renderMarkdown(content: string, emojis: Emoji[]): string {
  if (!content) return content;

  const linkedContent = linkMentions(content);
  const emojiByCode = new Map(emojis.map((emoji) => [emoji.code, emoji]));
  const withEmojis =
    emojiByCode.size === 0
      ? linkedContent
      : linkedContent.replace(/:([^\s:]+):/g, (match) => {
          const emoji = emojiByCode.get(match);
          if (!emoji) return match;
          const alt = emoji.name.replace(/[[\]]/g, "");
          const url = appendRaycastImageSize(
            emoji.img_url,
            EMOJI_SIZE,
            EMOJI_SIZE,
          );
          return `![${alt}](${url})`;
        });

  return withEmojis.replace(
    MARKDOWN_IMAGE_PATTERN,
    (match, alt: string, url: string, title = "") => {
      const sizedUrl = appendRaycastImageSize(url, CONTENT_IMAGE_WIDTH);
      if (sizedUrl === url) return match;
      return `![${alt}](${sizedUrl}${title})`;
    },
  );
}

export function commentReactions(comment: CommentItem) {
  return comment.reactions_summary ?? comment.reactions ?? [];
}

export function commentFloorLabel(floorPath: string | undefined): string {
  return floorPath ? `#${floorPath}` : "#?";
}

export function commentPreview(comment: CommentItem): string {
  if (comment.is_deleted) return UI.common.deletedComment;

  const text = (comment.content ?? "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, UI.common.image)
    .replace(/[#>*_`~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return UI.common.emptyComment;
  return text.length > 90 ? `${text.slice(0, 89)}…` : text;
}

export function commentParentPreview(comment: CommentItem): string | undefined {
  const parent = comment.parent;
  if (!parent) return undefined;

  const author = parent.author?.username ?? UI.common.anonymous;
  if (parent.is_deleted) return UI.format.parentDeleted(author);

  const text = (parent.content ?? "").replace(/\s+/g, " ").trim();
  if (!text) return author;
  return UI.format.parentText(
    author,
    text.length > 48 ? `${text.slice(0, 47)}…` : text,
  );
}

export function commentReactionSummary(comment: CommentItem): string {
  const reactions = commentReactions(comment);
  if (reactions.length === 0) return UI.common.none;

  return reactions
    .map((reaction) => {
      const count =
        typeof reaction.count === "number" ? ` ${reaction.count}` : "";
      return `${reaction.emoji ?? "•"}${count}`;
    })
    .join(" · ");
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
  author: { username?: string } | null | undefined,
  size = 20,
  source?: string,
): string {
  if (!author) return "👤";

  const resolvedSource = source || fallbackAvatarUrl(author.username ?? "");
  return `<img src="${escapeHtml(resolvedSource)}" width="${size}" height="${size}" alt="" align="absmiddle" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;" />`;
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

  if (author.is_pro) {
    icons.push(renderInlineIcon(PRO_ICON_URL, 14, "2Libra Pro"));
  }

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

export function renderAuthorMarkdown(
  author: AuthorLike | null | undefined,
  options: {
    includeLevel?: boolean;
    tags?: string[];
    showIcons?: boolean;
  } = {},
): string {
  if (!author || !author.username) return `**${UI.common.anonymous}**`;

  const icons = options.showIcons === false ? "" : renderAuthorIcons(author);
  const parts = [`**${author.username}**${icons}`];

  if (options.tags?.length) {
    parts.push(options.tags.join(" · "));
  }
  if (options.includeLevel && typeof author.level === "number") {
    parts.push(`Lv.${author.level}`);
  }

  return parts.join(" · ");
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
  const pills = renderReactionPills(reactions);
  return UI.format.reactionBar(pills);
}
