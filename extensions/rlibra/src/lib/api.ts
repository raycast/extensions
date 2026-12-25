import {
  AuthExpiredError,
  getAuthSessionVersion,
  getValidAccessToken,
  logout,
  refreshAccessToken,
} from "./auth";
import { ApiError, parseEnvelope } from "./envelope";
import { isAbortError, requestHttp } from "./http";
import { UI } from "./strings";

export { ApiError } from "./envelope";

const API_BASE = "https://2libra.com/api/v1";

export type HotPeriod = "24h" | "7d";

export interface BadgeInfo {
  id?: string;
  code?: string;
  name?: string;
  description?: string;
  icon_url?: string;
  icon_url_large?: string;
}

export interface EquippedBadge {
  id?: string;
  user_id?: string;
  badge_id?: string;
  badge?: BadgeInfo;
  equipped_at?: string;
  status?: { text?: string; updated_at?: number } | null;
}

export interface UserAbout {
  content?: string | null;
  is_public?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  emojiMap?: Record<string, string>;
  achievement_count?: Record<string, string>;
  constantsLabel?: Record<string, string>;
}

export interface RewardRecord {
  id?: string;
  user_id?: string;
  user?: {
    id?: string;
    username?: string;
    avatar_url?: string | null;
  } | null;
  type?: string;
  amount?: number;
  post_id?: string | null;
  comment_id?: string | null;
  rss_article_id?: string | null;
  receiver_id?: string | null;
  created_at?: string;
}

export interface PostAuthor {
  id: string;
  username: string;
  avatar_url: string | null;
  level?: number;
  is_pro?: boolean;
  role?: string;
  equipped_badges?: EquippedBadge[];
}

export interface PostNode {
  id: string;
  slug: string;
  name: string;
  main_emojis?: string[];
  sub_emojis?: string[];
}

export interface PostTag {
  name: string;
}

export interface PostSummary {
  id: string;
  short_id: string;
  title: string;
  type?: string;
  is_pinned?: boolean;
  comment_count: number;
  views?: number;
  created_at: string;
  updated_at?: string;
  author: PostAuthor | null;
  node: PostNode;
  tags?: PostTag[];
}

export interface AccessGuard {
  type: "login" | "level" | "attribute" | "guardian" | string;
  level?: number;
  attr?: string;
  passed: boolean;
}

export interface PostDetail extends PostSummary {
  content: string;
  content_html?: string;
  comments_closed?: boolean;
  access_guard?: AccessGuard | null;
  postscripts?: unknown[];
  reactions_summary?: CommentReaction[];
  my_reactions?: ReactionChoice[];
  rewards?: RewardRecord[];
  is_anonymous_author?: boolean;
}

export interface PostsPage {
  posts: PostSummary[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface CommentAuthor {
  id: string;
  username: string;
  avatar_url?: string | null;
  level?: number;
  is_pro?: boolean;
  role?: string;
  equipped_badges?: EquippedBadge[];
}

export interface CommentReaction {
  emoji?: string;
  count?: number;
  mine?: boolean;
}

export type ReactionChoice = string | CommentReaction;

export interface CommentParent {
  id: string;
  content?: string;
  author?: CommentAuthor | null;
  floor?: number | null;
  flat_floor?: number | null;
  located_floor?: number | null;
  parent?: CommentParent | null;
  is_deleted?: boolean;
}

export interface CommentItem {
  id: string;
  content: string;
  author: CommentAuthor | null;
  alias_id?: string | null;
  parent_id?: string | null;
  parent?: CommentParent | null;
  children?: CommentItem[] | null;
  floor?: number | null;
  flat_floor?: number | null;
  located_floor?: number | null;
  level?: number;
  is_deleted?: boolean;
  bookmark_count?: number;
  created_at: string;
  updated_at?: string;
  status?: string;
  reactions?: CommentReaction[];
  reactions_summary?: CommentReaction[];
  my_reactions?: ReactionChoice[];
  rewards?: RewardRecord[];
  my_bookmarked?: boolean;
  violation_pending?: boolean;
}

export interface RepliesPage {
  items: CommentItem[];
  pinned_comments?: CommentItem[];
  pinned?: CommentItem[];
  pinned_comment_ids?: string[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface Emoji {
  id: string;
  code: string;
  name: string;
  img_url: string;
  names?: string[];
  keywords?: string[];
}

export const NOTIFICATION_TYPES = [
  "reply",
  "reply_mention",
  "mention",
  "reaction",
  "favorite",
  "comment_pin",
  "follow",
  "badge_unlocked",
  "level_up",
  "attribute_up",
  "get_reward",
  "pandora",
  "content_check",
  "system",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationFromUser {
  id?: string;
  username?: string;
  avatar_url?: string | null;
  is_pro?: boolean;
}

export interface NotificationPayload {
  postId?: string;
  postShortId?: string;
  postTitle?: string;
  postNodeSlug?: string;
  postSlug?: string;
  commentId?: string;
  commentText?: string;
  commentLevel?: number;
  target?: string;
  path?: string;
  articleTitle?: string;
  articleLink?: string;
  reactionType?: string;
  reactions?: Record<string, number>;
  relations?: Array<{
    emoji?: string;
    username?: string;
    avatar_url?: string | null;
    from_user_id?: string;
    created_at?: string;
    is_pro?: boolean;
  }>;
  amount?: number;
  rewardType?: string;
  message?: string;
  error?: string;
  event_name?: string;
  event_title?: string;
  contentType?: string;
  contentTitle?: string;
  badge_name?: string;
  followerUsername?: string;
  follower_username?: string;
  alias_id?: string;
  alias_name?: string;
  alias_avatar_url?: string | null;
  coins?: number;
  feedUrl?: string;
  consecutiveFailures?: number;
  rssFeedId?: string;
  post_short_id?: string;
  node_slug?: string;
  comment_id?: string;
  related_id?: string;
  [key: string]: unknown;
}

export interface NotificationItem {
  id: string;
  type: NotificationType | string;
  payload?: NotificationPayload | null;
  is_read?: boolean;
  created_at: string;
  from_user?: NotificationFromUser | null;
  emojis?: Record<string, string>;
  related_id?: string | null;
  path?: string | null;
}

export interface NotificationsPage {
  list: NotificationItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface NotificationUnreadCount {
  unread_count: number;
  badge_unread_count?: number;
  follow_unread_count?: number;
  home_unread_count?: number;
  community_unread_count?: number;
  watch_content_count?: number;
}

export interface GetNotificationsOptions {
  page?: number;
  limit?: number;
  type?: NotificationType;
  unreadOnly?: boolean;
  keyword?: string;
}

type AuthMode = "none" | "optional" | "required";

interface RequestOptions {
  signal?: AbortSignal;
  auth?: AuthMode;
  method?: "GET" | "POST";
  body?: unknown;
  headers?: Record<string, string>;
}

async function fetchApi<T>(
  url: string,
  signal: AbortSignal | undefined,
  token?: string,
  options: Pick<RequestOptions, "method" | "body" | "headers"> = {},
): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: string | undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  return requestHttp<T>(
    url,
    {
      method: options.method ?? "GET",
      headers,
      body,
      signal,
    },
    (response) => parseEnvelope<T>(response),
  );
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const authMode = options.auth ?? "optional";
  const sessionVersion = getAuthSessionVersion();
  let token: string | undefined;

  if (authMode !== "none") {
    token = await getValidAccessToken();
  }

  if (token && getAuthSessionVersion() !== sessionVersion) {
    throw new AuthExpiredError();
  }

  if (authMode === "required" && !token) {
    throw new ApiError(UI.api.signInRequired, 401, "unauthorized");
  }

  try {
    return await fetchApi<T>(url, options.signal, token, options);
  } catch (error) {
    if (options.signal?.aborted || isAbortError(error)) throw error;
    if (!token) throw error;

    if (error instanceof ApiError && error.status === 401) {
      if (getAuthSessionVersion() !== sessionVersion) {
        throw error;
      }

      const refreshedToken = await refreshAccessToken();
      if (getAuthSessionVersion() !== sessionVersion) {
        throw error;
      }

      try {
        return await fetchApi<T>(url, options.signal, refreshedToken, options);
      } catch (retryError) {
        if (retryError instanceof ApiError && retryError.status === 401) {
          if (getAuthSessionVersion() !== sessionVersion) {
            throw retryError;
          }
          await logout();
          throw new AuthExpiredError();
        }
        if (
          retryError instanceof ApiError &&
          retryError.status === 403 &&
          retryError.code === "insufficient_scope" &&
          authMode === "optional"
        ) {
          return fetchApi<T>(url, options.signal, undefined, options);
        }
        throw retryError;
      }
    }

    if (
      error instanceof ApiError &&
      error.status === 403 &&
      error.code === "insufficient_scope" &&
      authMode === "optional"
    ) {
      return fetchApi<T>(url, options.signal, undefined, options);
    }

    throw error;
  }
}

export async function getLatestPosts(
  page = 1,
  limit = 20,
  signal?: AbortSignal,
): Promise<PostsPage> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  const result = await request<PostsPage | null>(
    `/topics/latest?${params.toString()}`,
    { signal },
  );
  if (!result || !Array.isArray(result.posts)) {
    throw new ApiError(UI.api.invalidPostList, 0);
  }
  return result;
}

export async function getHotPosts(
  page = 1,
  limit = 20,
  period: HotPeriod = "24h",
  signal?: AbortSignal,
): Promise<PostsPage> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    period,
  });
  const result = await request<PostsPage | null>(
    `/topics/hot?${params.toString()}`,
    { signal },
  );
  if (!result || !Array.isArray(result.posts)) {
    throw new ApiError(UI.api.invalidPostList, 0);
  }
  return result;
}

export async function searchPosts(
  query: string,
  page = 1,
  limit = 20,
  signal?: AbortSignal,
): Promise<PostsPage> {
  const params = new URLSearchParams({
    q: query,
    type: "posts",
    page: String(page),
    limit: String(limit),
  });
  const result = await request<PostsPage | null>(
    `/search?${params.toString()}`,
    { signal },
  );
  if (!result || !Array.isArray(result.posts)) {
    throw new ApiError(UI.api.invalidSearch, 0);
  }
  return result;
}

export async function getPost(
  shortId: string,
  signal?: AbortSignal,
): Promise<PostDetail> {
  const post = await request<PostDetail | null>(
    `/topics/${encodeURIComponent(shortId)}`,
    { signal },
  );
  if (!post) {
    throw new ApiError(UI.api.postNotFound, 404, "not_found");
  }
  return post;
}

export async function getReplies(
  shortId: string,
  page = 1,
  limit = 30,
  signal?: AbortSignal,
): Promise<RepliesPage> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  const result = await request<RepliesPage | null>(
    `/topics/${encodeURIComponent(shortId)}/replies?${params.toString()}`,
    { signal },
  );
  if (!result) {
    throw new ApiError(UI.api.commentNotFound, 404, "not_found");
  }
  if (!Array.isArray(result.items)) {
    throw new ApiError(UI.api.invalidComments, 0);
  }
  return result;
}

export async function getEmojis(signal?: AbortSignal): Promise<Emoji[]> {
  const emojis = await request<Emoji[] | null>("/emojis", {
    signal,
    auth: "none",
  });
  if (!Array.isArray(emojis)) {
    throw new ApiError(UI.api.invalidEmojiMap, 0);
  }
  return emojis;
}

export async function getUserAbout(
  username: string,
  signal?: AbortSignal,
): Promise<UserAbout | null> {
  return request<UserAbout | null>(
    `/users/${encodeURIComponent(username)}/about`,
    { signal },
  );
}

export interface TopicReactionPayload {
  emoji: string;
  recUserId: string;
  path: string;
  postTitle: string;
  nodeId: string;
}

export interface ReplyReactionPayload {
  emoji: string;
  recUserId: string;
  path: string;
  comment: string;
  locatedFloor: number;
  flatFloor?: number;
  nodeId: string;
}

export interface CreateCommentPayload {
  content: string;
  parentId?: string;
  replyCommentId?: string;
  level?: number;
}

export type RewardPayload =
  | {
      type: "post";
      amount: number;
      post_id: string;
      path?: string;
    }
  | {
      type: "comment";
      amount: number;
      comment_id: string;
      path?: string;
    }
  | {
      type: "rss_article";
      amount: number;
      rss_article_id: string;
      path?: string;
    };

export async function reactToTopic(
  shortId: string,
  payload: TopicReactionPayload,
): Promise<unknown> {
  return request<unknown>(`/topics/${encodeURIComponent(shortId)}/reaction`, {
    method: "POST",
    auth: "required",
    body: payload,
  });
}

export async function reactToReply(
  replyId: string,
  payload: ReplyReactionPayload,
): Promise<unknown> {
  return request<unknown>(`/replies/${encodeURIComponent(replyId)}/reaction`, {
    method: "POST",
    auth: "required",
    body: payload,
  });
}

export async function createComment(
  shortId: string,
  payload: CreateCommentPayload,
  idempotencyKey: string,
): Promise<CommentItem | null> {
  return request<CommentItem | null>(
    `/topics/${encodeURIComponent(shortId)}/replies`,
    {
      method: "POST",
      auth: "required",
      headers: { "Idempotency-Key": idempotencyKey },
      body: payload,
    },
  );
}

export async function sendReward(
  payload: RewardPayload,
  idempotencyKey: string,
): Promise<RewardRecord | null> {
  return request<RewardRecord | null>("/rewards", {
    method: "POST",
    auth: "required",
    headers: { "Idempotency-Key": idempotencyKey },
    body: payload,
  });
}

export async function getCoinBalance(signal?: AbortSignal): Promise<number> {
  const result = await request<{ coins: number } | null>("/me/coins/balance", {
    signal,
    auth: "required",
  });
  if (!result || typeof result.coins !== "number") {
    throw new ApiError(UI.api.invalidBalance, 0);
  }
  return result.coins;
}

export async function getNotifications(
  options: GetNotificationsOptions = {},
  signal?: AbortSignal,
): Promise<NotificationsPage> {
  const params = new URLSearchParams({
    page: String(Math.max(1, Math.trunc(options.page ?? 1))),
    limit: String(Math.min(50, Math.max(1, Math.trunc(options.limit ?? 50)))),
  });
  if (options.type) params.set("type", options.type);
  if (options.unreadOnly) params.set("unread_only", "true");
  const keyword = options.keyword?.trim();
  if (keyword) params.set("keyword", keyword);

  const result = await request<NotificationsPage | null>(
    `/me/notifications?${params.toString()}`,
    { signal, auth: "required" },
  );
  if (!result || !Array.isArray(result.list)) {
    throw new ApiError(UI.api.invalidNotifications, 0);
  }
  return result;
}

export async function getNotificationUnreadCount(
  signal?: AbortSignal,
): Promise<NotificationUnreadCount> {
  const result = await request<NotificationUnreadCount | null>(
    "/me/notifications/unread-count",
    { signal, auth: "required" },
  );
  if (
    !result ||
    typeof result.unread_count !== "number" ||
    !Number.isFinite(result.unread_count)
  ) {
    throw new ApiError(UI.api.invalidNotificationCount, 0);
  }
  return result;
}

export async function markNotificationsRead(
  ids?: string[],
  signal?: AbortSignal,
): Promise<void> {
  if (ids && ids.length === 0) return;

  await request<{ ok?: boolean } | null>("/me/notifications/read", {
    method: "POST",
    auth: "required",
    signal,
    ...(ids ? { body: { id: ids.slice(0, 100) } } : {}),
  });
}

export function describeActionError(error: unknown): string {
  if (error instanceof AuthExpiredError) return UI.auth.expiredMessage;
  if (error instanceof ApiError && error.code === "insufficient_scope") {
    return UI.api.insufficientScope(error.message, error.requiredScope ?? []);
  }
  return describeError(error);
}

export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    const details = [
      error.code,
      error.field ? `field=${error.field}` : undefined,
      error.requiredScope?.length
        ? `required_scope=${error.requiredScope.join(",")}`
        : undefined,
    ].filter((detail): detail is string => Boolean(detail));
    return UI.api.withDetails(error.message, details);
  }
  if (error instanceof Error) return error.message;
  return UI.api.unknown;
}
