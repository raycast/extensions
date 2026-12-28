import { type CommentItem, type Emoji, getReplies } from "../lib/api";
import {
  authorLabel,
  commentFloorLabel,
  commentReactions,
  commentRoleTags,
  formatRelativeTime,
  PRO_ICON_URL,
  renderMention,
  renderAvatar,
  renderAuthorMarkdown,
  renderCapsulePill,
  renderMarkdown,
  renderReactionBar,
  renderRewardBar,
} from "../lib/format";
import { UI } from "../lib/strings";

const PAGE_LIMIT = 100;
const MAX_VISIBLE_LEVELS = 3;
const MARKDOWN_BLOCK_START =
  /^(?:#{1,6}(?:\s|$)|[-*+]\s|\d+\.\s|>|```|~~~|(?:\*{3,}|_{3,}|-{3,})(?:\s|$))/;

export interface FlattenedComment {
  comment: CommentItem;
  depth: number;
  floorPath: string;
  isPinned: boolean;
  replyParentId?: string;
}

export interface CommentDisplayNode extends FlattenedComment {
  children: CommentDisplayNode[];
}

export interface CommentsState {
  items: CommentItem[];
  pinned: CommentItem[];
}

interface OrderedComment {
  comment: CommentItem;
  order: number;
}

interface RootComment extends OrderedComment {
  isPinned: boolean;
}

function positiveFloor(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 1
    ? value
    : undefined;
}

function commentFloorNumber(comment: CommentItem): number | undefined {
  return positiveFloor(comment.floor) ?? positiveFloor(comment.flat_floor);
}

function commentTimestamp(comment: CommentItem): number {
  const timestamp = Date.parse(comment.created_at);
  return Number.isNaN(timestamp) ? Number.POSITIVE_INFINITY : timestamp;
}

function topLevelFloor(floorPath: string): string {
  return floorPath.split(".")[0] || "?";
}

function renderFloorLabel(floorPath: string): string {
  return renderCapsulePill(`#${topLevelFloor(floorPath)}`, {
    align: "right",
    textColor: "#F98B4B",
    fontSize: 13,
    fontWeight: 400,
    transparent: true,
  });
}

function compareChildComments(a: OrderedComment, b: OrderedComment): number {
  const aFloor =
    positiveFloor(a.comment.flat_floor) ?? positiveFloor(a.comment.floor);
  const bFloor =
    positiveFloor(b.comment.flat_floor) ?? positiveFloor(b.comment.floor);
  if (aFloor !== undefined || bFloor !== undefined) {
    if (aFloor === undefined) return 1;
    if (bFloor === undefined) return -1;
    if (aFloor !== bFloor) return aFloor - bFloor;
  }

  const aTimestamp = commentTimestamp(a.comment);
  const bTimestamp = commentTimestamp(b.comment);
  if (aTimestamp !== bTimestamp) return aTimestamp - bTimestamp;
  return a.order - b.order;
}

function compareRootComments(a: RootComment, b: RootComment): number {
  if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;

  const aFloor = commentFloorNumber(a.comment);
  const bFloor = commentFloorNumber(b.comment);
  if (aFloor !== undefined || bFloor !== undefined) {
    if (aFloor === undefined) return 1;
    if (bFloor === undefined) return -1;
    if (aFloor !== bFloor) return aFloor - bFloor;
  }

  const aTimestamp = commentTimestamp(a.comment);
  const bTimestamp = commentTimestamp(b.comment);
  if (aTimestamp !== bTimestamp) return aTimestamp - bTimestamp;
  return a.order - b.order;
}

export function buildCommentDisplayTree(
  items: CommentItem[],
  pinned: CommentItem[],
): CommentDisplayNode[] {
  const rootEntries: RootComment[] = [];
  const rootIds = new Set<string>();

  const addRoots = (comments: CommentItem[], isPinned: boolean) => {
    comments.forEach((comment, order) => {
      if (!comment?.id || rootIds.has(comment.id)) return;
      rootIds.add(comment.id);
      rootEntries.push({ comment, isPinned, order });
    });
  };

  addRoots(pinned, true);
  addRoots(items, false);
  rootEntries.sort(compareRootComments);

  const usedRootNumbers = new Set<number>();
  for (const { comment } of rootEntries) {
    const floorNumber = commentFloorNumber(comment);
    if (floorNumber !== undefined) usedRootNumbers.add(floorNumber);
  }

  let fallbackRootNumber = 1;
  const nextFallbackRootNumber = (): number => {
    while (usedRootNumbers.has(fallbackRootNumber)) {
      fallbackRootNumber += 1;
    }
    const number = fallbackRootNumber;
    usedRootNumbers.add(number);
    fallbackRootNumber += 1;
    return number;
  };

  const seen = new Set<string>();

  const buildNode = (
    comment: CommentItem,
    depth: number,
    floorPath: string,
    isPinned: boolean,
    parentReplyId?: string,
  ): CommentDisplayNode | undefined => {
    if (!comment?.id || seen.has(comment.id)) return undefined;
    seen.add(comment.id);

    const replyParentId =
      depth >= 2 ? (parentReplyId ?? comment.id) : comment.id;
    const node: CommentDisplayNode = {
      comment,
      depth,
      floorPath,
      isPinned,
      replyParentId,
      children: [],
    };

    const children = (comment.children ?? [])
      .map((child, order) => ({ comment: child, order }))
      .filter(({ comment: child }) => Boolean(child?.id))
      .sort(compareChildComments);

    for (const { comment: child } of children) {
      const childPath = `${floorPath}.${node.children.length + 1}`;
      const childNode = buildNode(
        child,
        depth + 1,
        childPath,
        false,
        depth === 1 ? comment.id : node.replyParentId,
      );
      if (childNode) node.children.push(childNode);
    }

    return node;
  };

  const roots: CommentDisplayNode[] = [];
  for (const entry of rootEntries) {
    const floorNumber =
      commentFloorNumber(entry.comment) ?? nextFallbackRootNumber();
    const node = buildNode(
      entry.comment,
      0,
      String(floorNumber),
      entry.isPinned,
    );
    if (node) roots.push(node);
  }

  return roots;
}

export function flattenDisplayTree(
  nodes: CommentDisplayNode[],
): FlattenedComment[] {
  const result: FlattenedComment[] = [];

  const walk = (node: CommentDisplayNode) => {
    result.push({
      comment: node.comment,
      depth: node.depth,
      floorPath: node.floorPath,
      isPinned: node.isPinned,
      replyParentId: node.replyParentId,
    });
    for (const child of node.children) walk(child);
  };

  for (const node of nodes) walk(node);
  return result;
}

function mergeComments(
  previous: CommentItem[],
  next: CommentItem[],
): CommentItem[] {
  const seen = new Set(previous.map((comment) => comment.id));
  return [...previous, ...next.filter((comment) => !seen.has(comment.id))];
}

export function collectCommentAvatarUrls(state: CommentsState): string[] {
  const urls = new Set<string>();
  const seen = new Set<string>();

  const walk = (comment: CommentItem) => {
    if (!comment?.id || seen.has(comment.id)) return;
    seen.add(comment.id);
    if (comment.author?.avatar_url) urls.add(comment.author.avatar_url);
    if (comment.author?.is_pro) urls.add(PRO_ICON_URL);
    for (const reward of comment.rewards ?? []) {
      if (reward.user?.avatar_url) urls.add(reward.user.avatar_url);
    }
    for (const child of comment.children ?? []) walk(child);
  };

  for (const comment of [...state.pinned, ...state.items]) walk(comment);
  return [...urls];
}

export async function fetchAllReplies(
  shortId: string,
  signal?: AbortSignal,
): Promise<CommentsState> {
  const first = await getReplies(shortId, 1, PAGE_LIMIT, signal);
  let items = first.items ?? [];
  let pinned = first.pinned_comments ?? first.pinned ?? [];
  let page = first.page ?? 1;
  let totalPages = first.total_pages ?? 1;

  while (page < totalPages) {
    const nextPage = page + 1;
    const result = await getReplies(shortId, nextPage, PAGE_LIMIT, signal);
    if (!result.items?.length) break;

    items = mergeComments(items, result.items);
    pinned = mergeComments(
      pinned,
      result.pinned_comments ?? result.pinned ?? [],
    );

    const returnedPage = result.page ?? nextPage;
    if (returnedPage <= page) break;
    page = returnedPage;
    totalPages = result.total_pages ?? totalPages;
  }

  return { items, pinned };
}

function quoteBlock(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => (line.trim().length > 0 ? `> ${line}` : ">"))
    .join("\n");
}

function renderCommentTree(
  node: CommentDisplayNode,
  emojis: Emoji[],
  avatarSources: Record<string, string>,
  postAuthorId?: string,
  parentAuthor?: string,
): string {
  const { comment, depth, floorPath, isPinned } = node;

  const showIdentity = !comment.is_deleted && !comment.alias_id;
  const author = renderAuthorMarkdown(comment.author, {
    includeLevel: true,
    tags: commentRoleTags(comment, postAuthorId),
    showIcons: showIdentity,
  });
  const avatarUrl = comment.author?.avatar_url;
  const avatarSource = avatarUrl ? avatarSources[avatarUrl] : undefined;
  const timeLabel = formatRelativeTime(comment.created_at);
  const floorLabel = depth === 0 ? ` ${renderFloorLabel(floorPath)}` : "";
  const proSource = avatarSources[PRO_ICON_URL];
  const header = `${renderAvatar(comment.author, 22, avatarSource, showIdentity, proSource)} ${isPinned ? "📌 " : ""}${author} ｜ ${timeLabel}${floorLabel}`;
  const content = comment.content?.trim();
  const hasContentMention = Boolean(content?.startsWith("@"));
  const replyTarget =
    depth > 0 && (comment.is_deleted || !hasContentMention)
      ? renderMention(parentAuthor ?? comment.parent?.author?.username)
      : "";

  let body: string;
  if (comment.is_deleted) {
    body = replyTarget
      ? `${replyTarget}\n\n${UI.comments.deletedBold}`
      : UI.comments.deletedBold;
  } else {
    const renderedContent = content
      ? renderMarkdown(content, emojis)
      : UI.comments.emptyMarkdown;
    const replyPrefix = replyTarget
      ? MARKDOWN_BLOCK_START.test(renderedContent.trimStart())
        ? `${replyTarget}\n\n`
        : `${replyTarget} `
      : "";
    body = `${replyPrefix}${renderedContent}`;
  }

  if (!comment.is_deleted) {
    const interactionRow = [
      renderReactionBar(commentReactions(comment)),
      renderRewardBar(comment.rewards, avatarSources),
    ]
      .filter(Boolean)
      .join("  ");
    if (interactionRow) body += `\n\n${interactionRow}`;
  }

  let block = `${header}\n\n${body}`;

  const children = node.children
    .map((child) =>
      renderCommentTree(
        child,
        emojis,
        avatarSources,
        postAuthorId,
        comment.author?.username,
      ),
    )
    .filter(Boolean);

  if (children.length > 0) {
    const childrenMarkdown = children.join("\n\n");
    block += `\n\n${
      depth < MAX_VISIBLE_LEVELS - 1
        ? quoteBlock(childrenMarkdown)
        : childrenMarkdown
    }`;
  }

  return block;
}

export function buildCommentsMarkdown(
  roots: CommentDisplayNode[],
  emojis: Emoji[],
  avatarSources: Record<string, string>,
  postAuthorId?: string,
): string {
  const sections: string[] = [];

  for (const root of roots) {
    const markdown = renderCommentTree(
      root,
      emojis,
      avatarSources,
      postAuthorId,
    );
    if (markdown) sections.push(markdown);
  }

  if (sections.length === 0) return UI.comments.noneMarkdown;

  return sections.join("\n\n---\n\n");
}

export function buildCommentsPlainText(
  flattened: FlattenedComment[],
  postAuthorId?: string,
): string {
  return flattened
    .map(({ comment, floorPath, isPinned }) => {
      const tags = commentRoleTags(comment, postAuthorId);
      const tagText = tags.length > 0 ? ` [${tags.join(" / ")}]` : "";
      const header = `${isPinned ? UI.comments.pinnedPrefix : ""}${commentFloorLabel(floorPath)} ${authorLabel(comment.author, true)}${tagText}`;
      const content = comment.is_deleted
        ? UI.common.deletedComment
        : comment.content?.trim() || UI.common.emptyComment;
      return `${header}\n${content}`;
    })
    .join("\n\n");
}
