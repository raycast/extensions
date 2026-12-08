export type ExtensionPreferences = Preferences;

export type SpoilersMode = "summary" | "expand" | "none";

export type CookieSourceKind = "preference" | "local-storage" | "cookie-file" | "none";

export interface CookieEntry {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  expires?: number;
}

export interface StoredAccountMeta {
  username: string;
  user_id?: number;
  verified_at: string;
}

export interface StoredSessionBundle {
  cookies: CookieEntry[];
  userAgent?: string;
  proxyUrl?: string;
  account?: StoredAccountMeta;
  importedAt: string;
}

export interface ResolvedSessionConfig {
  cookies: CookieEntry[];
  source: CookieSourceKind;
  sourceLabel: string;
  sourceFp: string;
  fingerprint: string;
  hasAuthCookies: boolean;
  hasCfClearance: boolean;
  cookieNames: string[];
  userAgent: string;
  userAgentSource: "preference" | "bundle" | "default";
  proxyUrl?: string;
  proxyDisplay?: string;
  proxySource?: "preference" | "bundle";
  account?: StoredAccountMeta;
  hasSavedLocalStorage: boolean;
  preferenceOverridesSaved: boolean;
  rotatedOverlayCount: number;
  rotatedOverlayCookies: CookieEntry[];
  warning?: string;
}

export interface ParsedThreadRef {
  threadId?: number;
  postId?: number;
  page?: number;
  canonicalUrl?: string;
  rawUrl?: string;
  isMippedUrl: boolean;
}

export interface HideRequirement {
  metric: string;
  required: number | string;
  current?: number;
}

export interface HideBlock {
  status: "unlocked" | "locked_requirements" | "locked_unauthenticated";
  title: string;
  requirements?: HideRequirement[];
}

export interface AuthorStats {
  days?: number;
  messages?: number;
  reactions?: number;
  reputation?: number;
}

export interface ForumPost {
  post_id: number;
  thread_id?: number;
  page?: number;
  number?: string;
  author: string;
  author_id?: number;
  author_stats?: AuthorStats;
  created_at: string;
  timestamp?: number;
  edited_at?: string;
  permalink: string;
  text: string;
  text_truncated?: true;
  text_length?: number;
  hides?: HideBlock[];
  links?: string[];
  images?: string[];
  attachments?: Array<{ url: string; name?: string }>;
  reactions?: string;
}

export interface PollOption {
  id: number | null;
  text: string;
  votes?: string;
  percent?: string;
}

export interface ThreadPoll {
  question: string;
  total_votes?: string;
  can_vote: boolean;
  multiple?: boolean;
  options: PollOption[];
}

export interface ThreadInfo {
  thread_id: number;
  node_id?: number;
  title: string;
  prefix?: string;
  url: string;
  breadcrumbs: string[];
  author?: string;
  author_id?: number;
  created_at?: string;
  total_pages: number;
  current_page: number;
  is_locked: boolean;
  is_watched: boolean;
  tags?: string[];
  poll?: ThreadPoll;
  first_post?: ForumPost;
}

export interface ForumCategory {
  node_id: number;
  title: string;
  slug: string;
  url: string;
  parent_category?: string;
  parent_forum?: string;
  is_subforum?: boolean;
  threads?: string;
  messages?: string;
  latest_thread?: string;
  unread?: boolean;
}

export interface ForumPrefix {
  id: number;
  title: string;
}

export interface ThreadSummary {
  thread_id: number;
  title: string;
  prefix?: string;
  url: string;
  author?: string;
  author_id?: number;
  created_at?: string;
  replies?: string;
  views?: string;
  last_post_at?: string;
  last_post_author?: string;
  last_page: number;
  pinned?: true;
  locked?: true;
  unread?: true;
  forum?: string;
}

export interface ForumPageData {
  forum_title?: string;
  node_id?: number;
  url: string;
  page: number;
  total_pages: number;
  subforums: ForumCategory[];
  prefixes: ForumPrefix[];
  threads: ThreadSummary[];
  is_watched: boolean;
}

export interface ActivityFeedItem {
  actor?: string;
  text: string;
  url?: string;
  created_at?: string;
}

export interface TagSummary {
  tag: string;
  slug: string;
  url: string;
}

export interface SearchItem {
  kind: "post" | "thread" | "profile_post" | "conversation_message";
  post_id?: number;
  thread_id?: number;
  conversation_id?: number;
  title: string;
  prefix?: string;
  url: string;
  snippet: string;
  has_masked_hide?: true;
  author?: string;
  author_id?: number;
  post_number?: string;
  created_at?: string;
  timestamp?: number;
  forum?: string;
}

export interface SearchResponseData {
  query: string;
  search_url: string;
  older_url?: string;
  page: number;
  total_pages: number;
  items: SearchItem[];
}

export interface UserProfile {
  user_id: number;
  username: string;
  url: string;
  user_title?: string;
  registered_date?: string;
  days_registered?: number;
  last_activity?: string;
  messages: number;
  reactions: number;
  reputation: number;
  points: number;
  about?: Record<string, string>;
}

export interface DirectMessageSummary {
  conversation_id: number;
  title: string;
  url: string;
  starter?: string;
  participants: string[];
  replies?: string;
  last_message_at?: string;
  last_message_by?: string;
  unread?: true;
  starred?: true;
}

export interface DirectMessagePost {
  message_id: number;
  author: string;
  author_id?: number;
  created_at: string;
  timestamp?: number;
  text: string;
  images?: string[];
  links?: string[];
}

export interface DirectMessageThread {
  conversation_id: number;
  title: string;
  url: string;
  participants: string[];
  current_page: number;
  total_pages: number;
  messages: DirectMessagePost[];
}

export interface AlertItem {
  alert_id?: number;
  text: string;
  actor?: string;
  url?: string;
  created_at?: string;
  unread?: true;
}

export interface BookmarkItem {
  bookmark_id?: number;
  title: string;
  url?: string;
  post_id?: number;
  note?: string;
  labels?: string[];
  author?: string;
  created_at?: string;
}

export interface SessionStatus {
  logged_in: boolean;
  username?: string;
  user_id?: number;
  user_title?: string;
  stats?: {
    messages: number;
    reactions: number;
    reputation: number;
    points: number;
    registered_date?: string;
    days_registered?: number;
  };
  unread?: {
    alerts: number;
    direct_messages: number;
  };
  cookie_source: CookieSourceKind;
  cookie_source_label: string;
  cookie_names: string[];
  has_auth_cookies: boolean;
  has_cf_clearance: boolean;
  user_agent_source: "preference" | "bundle" | "default";
  proxy_display?: string;
  proxy_source?: "preference" | "bundle";
  has_saved_local_storage: boolean;
  preference_overrides_saved: boolean;
  rotated_overlay_count: number;
  warning?: string;
}

export interface RecentThreadEntry {
  thread_id: number;
  title: string;
  prefix?: string;
  forum?: string;
  url: string;
  inspected_at: number;
}
