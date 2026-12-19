import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  type CommentItem,
  type Emoji,
  describeError,
  getReplies,
} from "../lib/api";
import { getCachedAvatar, loadCircularAvatars } from "../lib/avatars";
import { loadEmojis } from "../lib/emojis";
import {
  authorLabel,
  commentFloorLabel,
  commentReactions,
  commentRoleTags,
  formatDate,
  renderMention,
  renderAvatar,
  renderAuthorMarkdown,
  renderMarkdown,
  renderReactionBar,
} from "../lib/format";
import type { AuthState } from "../lib/use-auth";
import { UI } from "../lib/strings";
import { CommentInteractionsView } from "./comment-interactions";
import { FullscreenLoadingView } from "./fullscreen-loading";

const PAGE_LIMIT = 100;
const MAX_VISIBLE_LEVELS = 3;
const MARKDOWN_BLOCK_START =
  /^(?:#{1,6}(?:\s|$)|[-*+]\s|\d+\.\s|>|```|~~~|(?:\*{3,}|_{3,}|-{3,})(?:\s|$))/;

interface CommentListProps {
  auth: AuthState;
  shortId: string;
  postUrl: string;
  postPath: string;
  commentCount?: number;
  nodeEmojis: string[];
  nodeId?: string;
  postAuthorId?: string;
}

export interface FlattenedComment {
  comment: CommentItem;
  depth: number;
  floorPath: string;
  isPinned: boolean;
}

interface CommentDisplayNode extends FlattenedComment {
  children: CommentDisplayNode[];
}

interface CommentsState {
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

function buildCommentDisplayTree(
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
  ): CommentDisplayNode | undefined => {
    if (!comment?.id || seen.has(comment.id)) return undefined;
    seen.add(comment.id);

    const node: CommentDisplayNode = {
      comment,
      depth,
      floorPath,
      isPinned,
      children: [],
    };

    const children = (comment.children ?? [])
      .map((child, order) => ({ comment: child, order }))
      .filter(({ comment: child }) => Boolean(child?.id))
      .sort(compareChildComments);

    for (const { comment: child } of children) {
      const childPath = `${floorPath}.${node.children.length + 1}`;
      const childNode = buildNode(child, depth + 1, childPath, false);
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

function flattenDisplayTree(nodes: CommentDisplayNode[]): FlattenedComment[] {
  const result: FlattenedComment[] = [];

  const walk = (node: CommentDisplayNode) => {
    result.push({
      comment: node.comment,
      depth: node.depth,
      floorPath: node.floorPath,
      isPinned: node.isPinned,
    });
    for (const child of node.children) walk(child);
  };

  for (const node of nodes) walk(node);
  return result;
}

function flattenComments(
  items: CommentItem[],
  pinned: CommentItem[],
): FlattenedComment[] {
  return flattenDisplayTree(buildCommentDisplayTree(items, pinned));
}

function mergeComments(
  previous: CommentItem[],
  next: CommentItem[],
): CommentItem[] {
  const seen = new Set(previous.map((comment) => comment.id));
  return [...previous, ...next.filter((comment) => !seen.has(comment.id))];
}

function collectAvatarUrls(state: CommentsState): string[] {
  const urls = new Set<string>();
  const seen = new Set<string>();

  const walk = (comment: CommentItem) => {
    if (!comment?.id || seen.has(comment.id)) return;
    seen.add(comment.id);
    if (comment.author?.avatar_url) urls.add(comment.author.avatar_url);
    for (const child of comment.children ?? []) walk(child);
  };

  for (const comment of [...state.pinned, ...state.items]) walk(comment);
  return [...urls];
}

async function fetchAllReplies(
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
): { markdown: string; count: number } {
  const { comment, depth, floorPath, isPinned } = node;

  const showIdentity = !comment.is_deleted && !comment.alias_id;
  const author = renderAuthorMarkdown(comment.author, {
    includeLevel: true,
    tags: commentRoleTags(comment, postAuthorId),
    showIcons: showIdentity,
  });
  const floor = ` · ${commentFloorLabel(floorPath)}`;
  const avatarUrl = comment.author?.avatar_url;
  const avatarSource = avatarUrl ? avatarSources[avatarUrl] : undefined;
  const header = `${renderAvatar(comment.author, 20, avatarSource)} ${isPinned ? "📌 " : ""}${author} _${formatDate(comment.created_at)}_${floor}`;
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
    body += `\n\n${renderReactionBar(commentReactions(comment))}`;
  }

  let block = `${header}\n\n${body}`;
  let count = 1;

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
    .filter((result) => result.markdown);

  for (const child of children) {
    count += child.count;
  }

  if (children.length > 0) {
    const childrenMarkdown = children
      .map((child) => child.markdown)
      .join("\n\n");
    block += `\n\n${
      depth < MAX_VISIBLE_LEVELS - 1
        ? quoteBlock(childrenMarkdown)
        : childrenMarkdown
    }`;
  }

  return { markdown: block, count };
}

function buildCommentsMarkdown(
  roots: CommentDisplayNode[],
  emojis: Emoji[],
  avatarSources: Record<string, string>,
  postUrl: string,
  postAuthorId?: string,
): string {
  const attribution = UI.comments.attribution(postUrl);
  const sections: string[] = [];
  let total = 0;

  for (const root of roots) {
    const result = renderCommentTree(root, emojis, avatarSources, postAuthorId);
    if (result.markdown) {
      sections.push(result.markdown);
      total += result.count;
    }
  }

  if (total === 0) {
    return `${UI.comments.noneMarkdown}\n\n---\n\n${attribution}`;
  }

  return `${UI.comments.totalHeading(total)}\n\n${sections.join("\n\n---\n\n")}\n\n---\n\n${attribution}`;
}

function buildCommentsPlainText(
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

export function CommentListView({
  auth,
  shortId,
  postUrl,
  postPath,
  commentCount,
  nodeEmojis,
  nodeId,
  postAuthorId,
}: CommentListProps) {
  const [comments, setComments] = useState<CommentsState>({
    items: [],
    pinned: [],
  });
  const [avatarSources, setAvatarSources] = useState<Record<string, string>>(
    {},
  );
  const [emojis, setEmojis] = useState<Emoji[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const latestRequest = useRef(0);
  const commentsRef = useRef(comments);

  useEffect(() => {
    commentsRef.current = comments;
  }, [comments]);

  useEffect(() => {
    const controller = new AbortController();
    loadEmojis(controller.signal)
      .then(setEmojis)
      .catch(() => {
        // Keep raw emoji shortcodes if the emoji mapping fails to load.
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const requestId = ++latestRequest.current;

    setIsLoading(true);
    setError(undefined);

    fetchAllReplies(shortId, controller.signal)
      .then((result) => {
        if (requestId !== latestRequest.current) return;
        setComments(result);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted || requestId !== latestRequest.current) {
          return;
        }
        const message = describeError(reason);
        const hasExistingComments =
          commentsRef.current.items.length > 0 ||
          commentsRef.current.pinned.length > 0;
        if (hasExistingComments) {
          void showToast({
            style: Toast.Style.Failure,
            title: UI.comments.refreshFailed,
            message,
          });
          return;
        }
        setError(message);
      })
      .finally(() => {
        if (requestId === latestRequest.current) setIsLoading(false);
      });

    return () => controller.abort();
  }, [shortId, reloadKey]);

  useEffect(() => {
    const urls = collectAvatarUrls(comments);
    if (urls.length === 0) return;

    const controller = new AbortController();
    let cancelled = false;
    loadCircularAvatars(urls, controller.signal)
      .then((loaded) => {
        if (cancelled || Object.keys(loaded).length === 0) return;
        setAvatarSources((previous) => ({ ...previous, ...loaded }));
      })
      .catch(() => {
        // Keep initial-based fallback avatars if avatar loading fails.
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [comments]);

  const refresh = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const reloadLatestComments = useCallback(async () => {
    const result = await fetchAllReplies(shortId);
    setComments(result);
    return flattenComments(result.items, result.pinned);
  }, [shortId]);

  const displayComments = useMemo(
    () => buildCommentDisplayTree(comments.items, comments.pinned),
    [comments.items, comments.pinned],
  );

  const flattened = useMemo(
    () => flattenDisplayTree(displayComments),
    [displayComments],
  );

  const resolvedAvatarSources = useMemo(() => {
    const result: Record<string, string> = {};
    for (const url of collectAvatarUrls(comments)) {
      const source = avatarSources[url] ?? getCachedAvatar(url);
      if (source) result[url] = source;
    }
    return result;
  }, [avatarSources, comments]);

  const markdown = useMemo(() => {
    if (error) return UI.comments.loadFailed(error);
    return buildCommentsMarkdown(
      displayComments,
      emojis,
      resolvedAvatarSources,
      postUrl,
      postAuthorId,
    );
  }, [
    displayComments,
    emojis,
    error,
    postAuthorId,
    postUrl,
    resolvedAvatarSources,
  ]);

  const navigationTitle = UI.comments.navigationTitle(commentCount);

  const plainText = useMemo(
    () => buildCommentsPlainText(flattened, postAuthorId),
    [flattened, postAuthorId],
  );

  if (isLoading && flattened.length === 0) {
    return (
      <FullscreenLoadingView
        navigationTitle={navigationTitle}
        title={UI.comments.loading}
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      markdown={markdown}
      actions={
        <ActionPanel>
          {error ? (
            <Action
              title={UI.common.retry}
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refresh}
            />
          ) : (
            <Action
              title={UI.common.refresh}
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refresh}
            />
          )}
          {auth.user && flattened.length > 0 ? (
            <Action.Push
              title={UI.comments.reactOrReward}
              icon={Icon.Emoji}
              target={
                <CommentInteractionsView
                  auth={auth}
                  comments={flattened}
                  nodeEmojis={nodeEmojis}
                  nodeId={nodeId}
                  postAuthorId={postAuthorId}
                  postPath={postPath}
                  onChanged={reloadLatestComments}
                />
              }
            />
          ) : null}
          {flattened.length > 0 ? (
            <Action.CopyToClipboard
              title={UI.comments.copyAll}
              content={plainText}
              icon={Icon.CopyClipboard}
            />
          ) : null}
          <Action.OpenInBrowser
            title={UI.comments.openPost}
            url={postUrl}
            icon={Icon.Globe}
          />
        </ActionPanel>
      }
    />
  );
}
