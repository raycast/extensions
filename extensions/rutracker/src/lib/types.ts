import type { QueryParamsInput, SupportedCharset } from "./encoding";

export type { QueryParamsInput, SupportedCharset };

/** Auto-generated preference type from `raycast-env.d.ts` (never hand-written). */
export type ExtensionPreferences = Preferences;

// ---------------------------------------------------------------------------
// Auth, Cookies & Session
// ---------------------------------------------------------------------------

export interface CookieEntry {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  /** Unix epoch seconds. */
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
  updatedAt: string;
  account?: StoredAccountMeta;
}

export type CookieSourceKind = "local_storage" | "preference" | "file" | "none";

export interface ResolvedSessionConfig {
  siteOrigin: string;
  proxyUrl?: string;
  proxyDisplay?: string;
  userAgent: string;
  downloadDirectory: string;
  cookies: CookieEntry[];
  cookieSource: CookieSourceKind;
  cookieSourceLabel: string;
  hasAuthCookies: boolean;
  hasCfClearance: boolean;
  cookieNames: string[];
  account?: StoredAccountMeta;
  authFingerprint: string;
}

export interface PageAuthMeta {
  logged_in: boolean;
  username?: string;
  user_id?: number;
  form_token?: string;
  pm_unread?: number;
}

export interface SessionStatusResult {
  logged_in: boolean;
  verified: boolean;
  username?: string;
  user_id?: number;
  has_form_token: boolean;
  pm_unread?: number;
  has_auth_cookies: boolean;
  has_cf_clearance: boolean;
  cookie_names: string[];
  cookie_source: CookieSourceKind;
  cookie_source_label: string;
  site_origin: string;
  proxy_display?: string;
  download_directory: string;
  user_agent: string;
  verified_at?: string;
  warning?: string;
}

// ---------------------------------------------------------------------------
// HTTP Transport
// ---------------------------------------------------------------------------

export type RateLimitBucketName = "api" | "forum" | "search" | "media";

export interface HttpRequestOptions {
  method?: "GET" | "POST";
  query?: QueryParamsInput;
  queryEncoding?: "cp1251" | "utf8";
  body?: Buffer | string;
  form?: QueryParamsInput;
  formEncoding?: "cp1251" | "utf8";
  keepBrackets?: boolean;
  headers?: Record<string, string>;
  followRedirects?: boolean;
  decodeCharset?: "auto" | SupportedCharset;
  defaultCharset?: SupportedCharset;
  timeoutMs?: number;
  retries?: number;
  /** Explicitly mark a POST request as read-only / safe to retry on transient transport errors. */
  idempotent?: boolean;
  sendCookies?: boolean;
  binary?: boolean;
  maxBytes?: number;
  bucket?: RateLimitBucketName;
  signal?: AbortSignal;
  throwOnCloudflare?: boolean;
}

export interface HttpResponse {
  status: number;
  url: string;
  finalUrl: string;
  headers: Record<string, string | string[]>;
  location?: string;
  buffer: Buffer;
  text: string;
  charset: SupportedCharset;
}

// ---------------------------------------------------------------------------
// Official Public API (`api.rutracker.cc/v1`) & Forum Tree
// ---------------------------------------------------------------------------

export interface TorrentStatusInfo {
  code?: number;
  symbol?: string;
  status: string;
  label_en: string;
  label_ru: string;
  downloadable?: boolean;
}

export interface ApiCatForumTreeRaw {
  format?: Record<string, unknown>;
  update_time?: number;
  update_time_humn?: string;
  result?: {
    c?: Record<string, string>;
    f?: Record<string, string>;
    tree?: Record<string, Record<string, number[]>>;
  };
  error?: { code?: number; text?: string };
}

export interface ApiPvcForumRaw {
  format?: Record<string, unknown>;
  update_time?: number;
  update_time_humn?: string;
  total_size_bytes?: number;
  result?: Record<string, unknown[]>;
  error?: { code?: number; text?: string };
}

export interface ApiTorTopicDataRaw {
  result?: Record<
    string,
    {
      info_hash?: string;
      forum_id?: number;
      poster_id?: number;
      size?: number;
      reg_time?: number;
      tor_status?: number;
      seeders?: number;
      topic_title?: string;
      seeder_last_seen?: number;
    } | null
  >;
  error?: { code?: number; text?: string };
}

export interface ForumCategorySummary {
  id: number;
  title: string;
}

export interface ForumTreeItem {
  id: number;
  name: string;
  category_id: number;
  category_name?: string;
  depth: number;
  parent_id?: number;
  url: string;
}

export interface ForumTreeParsed {
  updated_at?: string;
  categories: ForumCategorySummary[];
  forums: ForumTreeItem[];
}

export interface ForumIndexSubforum {
  id: number;
  name: string;
  url: string;
}

export interface ForumIndexForum {
  id: number;
  name: string;
  url: string;
  description?: string;
  subforums?: ForumIndexSubforum[];
}

export interface ForumIndexCategory {
  id: number;
  title: string;
  url: string;
  forums: ForumIndexForum[];
}

export interface BreadcrumbItem {
  title: string;
  url: string;
  category_id?: number;
  forum_id?: number;
}

export interface PaginationInfo {
  page: number;
  total_pages: number;
  total_items?: number;
  has_next: boolean;
}

// ---------------------------------------------------------------------------
// Catalog: ViewForum & Tracker Search
// ---------------------------------------------------------------------------

export type TopicSectionKind = "rules" | "important" | "announcement" | "moderation" | "pinned" | "regular";

export interface ForumSubforumSummary {
  forum_id: number;
  name: string;
  url: string;
  topics_count?: number;
  posts_count?: number;
  last_topic_id?: number;
  last_topic_title?: string;
  last_post_at?: string;
}

export interface ForumTopicItem {
  topic_id: number;
  title: string;
  url: string;
  section: TopicSectionKind;
  status?: string;
  status_symbol?: string;
  status_code?: number;
  is_locked?: boolean;
  is_unread?: boolean;
  author?: string;
  author_id?: number;
  size_bytes?: number;
  size_human?: string;
  seeders?: number;
  leechers?: number;
  replies?: number;
  downloads?: number;
  last_post_at?: string;
  last_post_author?: string;
  last_post_author_id?: number;
  last_post_id?: number;
  dl_url?: string;
}

export interface ViewForumPageResult {
  forum_id: number;
  title: string;
  url: string;
  breadcrumbs: BreadcrumbItem[];
  subforums?: ForumSubforumSummary[];
  topics: ForumTopicItem[];
  page: number;
  total_pages: number;
  has_next: boolean;
  forum_message?: string;
}

export type ViewForumSortField = "last_post" | "title" | "created";
export type TrackerSortField = "seeders" | "date" | "size" | "downloads" | "title" | "leechers";
export type TrackerSortOrder = "desc" | "asc";

export interface TrackerSearchItem {
  topic_id: number;
  title: string;
  url: string;
  forum_id?: number;
  forum_name?: string;
  status?: string;
  status_symbol?: string;
  status_code?: number;
  author?: string;
  author_id?: number;
  size_bytes?: number;
  size_human?: string;
  seeders: number;
  leechers: number;
  downloads?: number;
  registered_at?: string;
  registered_ts?: number;
  dl_url?: string;
}

export interface TrackerSearchPageResult {
  items: TrackerSearchItem[];
  page: number;
  total_pages: number;
  total_results?: number;
  capped_at_500?: boolean;
  search_id?: string;
  has_next: boolean;
  forum_message?: string;
}

// ---------------------------------------------------------------------------
// Topics, Torrents, Polls & Filelists
// ---------------------------------------------------------------------------

export type SpoilerMode = "expand" | "summary" | "none";

export interface PostRenderOptions {
  include_quotes?: boolean;
  spoilers?: SpoilerMode;
  spoiler_filter?: string;
  max_post_length?: number;
  max_spoilers_depth?: number;
}

export interface SpoilerNode {
  title: string;
  depth: number;
  path: string;
  char_length: number;
  images_count?: number;
}

export interface ImageCandidate {
  url: string;
  thumbnail_url?: string;
  alt?: string;
}

export interface ForumPost {
  post_id: number;
  post_number?: number;
  topic_id?: number;
  date?: string;
  author: string;
  author_id?: number;
  author_role?: string;
  is_op?: boolean;
  text: string;
  text_truncated?: boolean;
  text_length?: number;
  spoilers?: SpoilerNode[];
  total_spoilers?: number;
  images?: ImageCandidate[];
  total_images?: number;
  url: string;
}

export interface TorrentMeta {
  topic_id: number;
  title?: string;
  url?: string;
  forum_id?: number;
  forum_name?: string;
  info_hash?: string;
  magnet?: string;
  size_bytes?: number;
  size_human?: string;
  seeders?: number;
  leechers?: number;
  downloads?: number;
  registered_at?: string;
  registered_ts?: number;
  seeder_last_seen?: string;
  tor_status_code?: number;
  tor_status_symbol?: string;
  tor_status?: string;
  torrent_type?: string;
  torrent_file_size?: string;
  dl_url?: string;
  author?: string;
  author_id?: number;
  keeping_priority?: number;
  keepers_count?: number;
  source?: "api" | "pvc" | "html";
}

export interface PollOption {
  index: number;
  text: string;
  votes: number;
  percent: number;
}

export interface TopicPoll {
  title: string;
  total_votes: number;
  can_vote?: boolean;
  options: PollOption[];
}

export interface TopicPageResult {
  topic_id: number;
  forum_id?: number;
  title: string;
  url: string;
  breadcrumbs: BreadcrumbItem[];
  torrent?: TorrentMeta;
  poll?: TopicPoll;
  t_hash?: string;
  is_locked?: boolean;
  page: number;
  total_pages: number;
  has_next: boolean;
  posts: ForumPost[];
  form_token?: string;
  forum_message?: string;
  /** Populated when live forum HTML failed and public `api.rutracker.cc` metadata was returned instead. */
  fallback_notice?: string;
  data_source: "live" | "api_fallback";
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: "dir" | "file";
  size_bytes?: number;
  size_human?: string;
  files_count?: number;
  children?: FileTreeNode[];
}

export interface FlatFileEntry {
  path: string;
  name: string;
  dir: string;
  size_bytes: number;
  size_human: string;
}

export interface FilelistResult {
  topic_id: number;
  total_files: number;
  total_dirs: number;
  total_size_bytes: number;
  total_size_human: string;
  filtered_files?: number;
  tree?: FileTreeNode[];
  files: FlatFileEntry[];
}

export interface DownloadTorrentResult {
  topic_id: number;
  output_path: string;
  filename: string;
  bytes_written: number;
  sha256: string;
  content_type: string;
  source_url: string;
  info_hash?: string;
  magnet?: string;
}

// ---------------------------------------------------------------------------
// Bookmarks & Private Messages
// ---------------------------------------------------------------------------

export interface BookmarkItem {
  topic_id: number;
  forum_id?: number;
  forum_name?: string;
  title: string;
  url: string;
  author?: string;
  author_id?: number;
  replies?: number;
  last_post_at?: string;
  last_post_author?: string;
  has_unread?: boolean;
}

export interface BookmarksPageResult {
  items: BookmarkItem[];
  page: number;
  total_pages: number;
  has_next: boolean;
  forum_message?: string;
}

export type PmFolder = "inbox" | "sentbox" | "outbox" | "savebox";

export interface PmListItem {
  pm_id: number;
  subject: string;
  url: string;
  user?: string;
  user_id?: number;
  date?: string;
  is_unread?: boolean;
}

export interface PmFolderResult {
  folder: PmFolder;
  items: PmListItem[];
  page: number;
  total_pages: number;
  has_next: boolean;
  forum_message?: string;
}

export interface PmMessageResult {
  pm_id: number;
  folder?: PmFolder;
  subject: string;
  from?: string;
  from_id?: number;
  to?: string;
  to_id?: number;
  date?: string;
  text: string;
  url: string;
  images?: ImageCandidate[];
}

export interface ActionFeedback {
  ok: boolean;
  message?: string;
  error?: string;
  post_id?: number;
  topic_id?: number;
  url?: string;
}

export interface RecentTopicEntry {
  topic_id: number;
  title: string;
  forum_name?: string;
  size_human?: string;
  inspected_at: number;
}
