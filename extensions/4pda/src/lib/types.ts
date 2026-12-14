export type ExtensionPreferences = Preferences;

export interface CookieEntry {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  expires?: number;
}

export interface StoredCookieBundle {
  cookies: CookieEntry[];
  source: string;
  updated_at: string;
}

export type ActiveCookieSource = "local-storage" | "preferences" | "cookie-file" | "none";

export interface ResolvedSessionInfo {
  cookies: CookieEntry[];
  source: ActiveCookieSource;
  sourceLabel: string;
  fingerprint: string;
  hasAuthCookies: boolean;
  hasCfClearance: boolean;
  memberId?: number;
  cookieNames: string[];
  warning?: string;
}

export interface EventNotificationItem {
  target: string;
  rev: number;
  count: number;
  href: string;
  title: string;
  subtitle?: string;
}

export interface PageAuthState {
  logged_in: boolean;
  member_id?: number;
  auth_key?: string;
  qms_unread?: number;
  events?: EventNotificationItem[];
}

export interface InspectorFavItem {
  topic_id: number;
  title: string;
  msg_count: number;
  last_user_id: number;
  last_user: string;
  timestamp: number;
  last_read_ts: number;
  is_important: boolean;
}

export interface InspectorQmsItem {
  dialog_id: number;
  title: string;
  user_id: number;
  username: string;
  timestamp: number;
  unread_count: number;
  is_system?: boolean;
}

export interface SessionStatusResult {
  verified: boolean;
  logged_in: boolean;
  member_id?: number;
  username?: string;
  group?: string;
  has_auth_key: boolean;
  qms_unread?: number;
  events?: EventNotificationItem[];
  unread_favorites_count?: number;
  unread_favorites?: InspectorFavItem[];
  unread_qms_dialogs_count?: number;
  unread_qms_dialogs?: InspectorQmsItem[];
  cookie_source: ActiveCookieSource;
  cookie_source_label: string;
  cookie_names: string[];
  has_auth_cookies: boolean;
  has_cf_clearance: boolean;
  cookie_warning?: string;
}

export interface ForumTreeItem {
  id: number;
  name: string;
  depth: number;
  parent_id?: number;
  url: string;
}

export interface ForumSubforumLink {
  id: number;
  name: string;
  url: string;
}

export interface ForumIndexItem {
  id: number;
  name: string;
  url: string;
  description?: string;
  subforums?: ForumSubforumLink[];
  topics_count?: number;
  replies_count?: number;
  last_post_date?: string;
  last_topic_id?: number;
  last_topic_title?: string;
  last_author?: string;
  last_author_id?: number;
}

export interface ForumCategoryNode {
  id: number;
  title: string;
  url: string;
  forums: ForumIndexItem[];
}

export interface BreadcrumbItem {
  title: string;
  url: string;
  forum_id?: number;
}

export type TopicSectionKind = "announcement" | "pinned" | "regular";

export interface TopicSummary {
  topic_id: number;
  title: string;
  url: string;
  subtitle?: string;
  section: TopicSectionKind;
  is_pinned?: boolean;
  has_poll?: boolean;
  has_unread?: boolean;
  is_closed?: boolean;
  curator?: string;
  curator_id?: number;
  replies: number;
  views: number;
  author?: string;
  author_id?: number;
  last_post_date?: string;
  last_post_author?: string;
  last_post_author_id?: number;
  pages_count?: number;
}

export interface SubforumPageResult {
  forum_id: number;
  title: string;
  url: string;
  breadcrumbs: BreadcrumbItem[];
  subforums?: ForumIndexItem[];
  topics: TopicSummary[];
  page: number;
  total_pages: number;
  has_next: boolean;
}

export type SpoilerMode = "expand" | "summary" | "none";

export interface PostRenderOptions {
  include_quotes?: boolean;
  include_author_info?: boolean;
  spoilers?: SpoilerMode;
  spoiler_filter?: string;
  max_post_length?: number;
  max_spoilers_depth?: number;
  max_spoilers_outline?: number;
  max_images_outline?: number;
  output_format?: "markdown" | "bbcode";
}

export interface SpoilerNode {
  title: string;
  depth: number;
  path: string;
  char_length: number;
  images_count?: number;
  attachments_count?: number;
}

export interface ImageCandidate {
  url: string;
  thumbnail_url?: string;
  attach_id?: number;
  alt?: string;
  width?: number;
  height?: number;
  size_label?: string;
}

export interface PostAttachment {
  id?: number;
  filename: string;
  url: string;
  size?: string;
  downloads?: number;
  is_image?: boolean;
  thumbnail_url?: string;
}

export interface PostAuthorInfo {
  username: string;
  user_id?: number;
  avatar?: string;
  title?: string;
  group?: string;
  online?: boolean;
  posts_count?: number;
  reg_date?: string;
  reputation?: number;
  device_name?: string;
  device_url?: string;
}

export interface ForumPost {
  post_id: number;
  post_number?: number;
  topic_id?: number;
  topic_title?: string;
  date: string;
  author: string;
  author_id?: number;
  author_group?: string;
  author_info?: PostAuthorInfo;
  is_pinned_header?: boolean;
  text: string;
  text_truncated?: boolean;
  text_length?: number;
  spoilers?: SpoilerNode[];
  total_spoilers?: number;
  images?: ImageCandidate[];
  total_images?: number;
  attachments?: PostAttachment[];
  edit_notice?: string;
  edit_reason?: string;
  edited_at?: string;
  edited_by?: string;
  karma?: number;
  my_vote?: number;
  url: string;
}

export interface PollOption {
  index: number;
  label: string;
  input_name?: string;
  input_type?: "checkbox" | "radio";
  input_value?: string;
  votes?: number;
  percent?: number;
}

export interface PollQuestion {
  index: number;
  title: string;
  multi_select: boolean;
  options: PollOption[];
}

export interface TopicPoll {
  title: string;
  total_votes: number;
  can_vote: boolean;
  has_results: boolean;
  action_url?: string;
  questions: PollQuestion[];
}

export interface TopicPageResult {
  topic_id: number;
  forum_id?: number;
  title: string;
  subtitle?: string;
  url: string;
  breadcrumbs: BreadcrumbItem[];
  curator?: string;
  curator_id?: number;
  is_favorite?: boolean;
  fav_id?: number;
  has_pinned_header?: boolean;
  pinned_header?: ForumPost;
  poll?: TopicPoll;
  page: number;
  total_pages: number;
  total_posts?: number;
  posts: ForumPost[];
  auth_key?: string;
}

export interface SearchPostResult {
  query?: string;
  page: number;
  total_pages: number;
  has_next: boolean;
  stopped_by_since?: boolean;
  posts: ForumPost[];
}

export interface SearchTopicItem {
  topic_id: number;
  title: string;
  url: string;
  subtitle?: string;
  forum_id?: number;
  forum_name?: string;
  author?: string;
  author_id?: number;
  replies: number;
  views: number;
  last_post_date?: string;
  last_post_author?: string;
  has_unread?: boolean;
}

export interface SearchTopicResult {
  query?: string;
  page: number;
  total_pages: number;
  has_next: boolean;
  stopped_by_since?: boolean;
  topics: SearchTopicItem[];
}

export interface UserDevice {
  name: string;
  url: string;
  slug?: string;
}

export interface UserProfile {
  user_id: number;
  username: string;
  url: string;
  group?: string;
  avatar?: string;
  status?: string;
  reg_date?: string;
  last_seen?: string;
  gender?: string;
  city?: string;
  birthday?: string;
  local_time?: string;
  signature?: string;
  about?: string;
  note?: string;
  devices?: UserDevice[];
  site_karma?: number;
  site_posts?: number;
  site_comments?: number;
  forum_reputation?: number;
  forum_topics?: number;
  forum_posts?: number;
  info?: Record<string, string>;
}

export interface ReputationEntry {
  user: string;
  user_id?: number;
  target_title?: string;
  target_url?: string;
  reason: string;
  direction: "up" | "down";
  date: string;
}

export interface ReputationHistoryResult {
  user_id: number;
  username?: string;
  mode: "to" | "from";
  page: number;
  total_pages: number;
  has_next: boolean;
  entries: ReputationEntry[];
}

export type FavoriteTrackType = "none" | "delayed" | "immediate" | "daily" | "weekly" | "pinned";

export interface FavoriteItem {
  fav_id: number;
  topic_id?: number;
  forum_id?: number;
  title: string;
  url: string;
  is_pinned?: boolean;
  has_unread?: boolean;
  replies?: number;
  author?: string;
  author_id?: number;
  last_post_date?: string;
  last_post_author?: string;
  track_type?: FavoriteTrackType;
  track_label?: string;
}

export interface FavoritesPageResult {
  items: FavoriteItem[];
  page: number;
  total_pages: number;
  has_next: boolean;
}

export interface MentionItem {
  is_read: boolean;
  topic_id?: number;
  topic_title?: string;
  post: ForumPost;
}

export interface MentionsPageResult {
  items: MentionItem[];
  page: number;
  total_pages: number;
  has_next: boolean;
}

export interface DevDbSpecRow {
  section?: string;
  key: string;
  value: string;
}

export interface DevDbDevice {
  slug: string;
  title: string;
  url: string;
  photo?: string;
  specs: DevDbSpecRow[];
}

export interface DevDbSearchItem {
  slug: string;
  title: string;
  url: string;
  thumbnail?: string;
}

export interface PostEditFormResult {
  allowed: boolean;
  error?: string;
  bbcode?: string;
  snapback?: string;
  edit_reason?: string;
  auth_key?: string;
  forum_id?: number;
  topic_id?: number;
  post_id?: number;
}

export interface ActionFeedback {
  ok: boolean;
  error?: string;
  message?: string;
}

export interface QmsContact {
  member_id: number;
  username: string;
  avatar?: string;
  unread_count: number;
  url: string;
}

export interface QmsDialog {
  thread_id: number;
  title: string;
  member_id?: number;
  username?: string;
  last_message_id?: number;
  unread_count: number;
  date?: string;
  url: string;
}

export interface QmsMessage {
  message_id: number;
  is_own: boolean;
  is_unread: boolean;
  date?: string;
  text: string;
  text_truncated?: boolean;
  text_length?: number;
  images?: ImageCandidate[];
  total_images?: number;
  attachments?: PostAttachment[];
}

export interface QmsThreadResult {
  thread_id: number;
  thread_title?: string;
  member_id?: number;
  username?: string;
  messages: QmsMessage[];
}

export interface QmsXhrEnvelope {
  data: Record<string, unknown> | null;
  content_html: string;
}

export interface QmsAutocompleteUser {
  user_id: number;
  username: string;
  group_id?: number;
  avatar?: string;
}

export interface QmsBlacklistUser {
  user_id: number;
  username: string;
}

export interface NewsFeedItem {
  article_id: number;
  title: string;
  url: string;
  excerpt?: string;
  published_at?: string;
  author?: string;
  author_id?: number;
  comments_count?: number;
  thumbnail?: string;
}

export interface NewsFeedResult {
  url?: string;
  page: number;
  total_pages?: number;
  has_next: boolean;
  items: NewsFeedItem[];
}

export interface NewsSearchResult {
  query?: string;
  total_site_results?: number;
  total_forum_results?: number;
  page: number;
  total_pages?: number;
  has_next: boolean;
  stopped_by_since?: boolean;
  items: NewsFeedItem[];
}

export interface NewsComment {
  comment_id: number;
  parent_id?: number;
  depth: number;
  author: string;
  author_id?: number;
  date?: string;
  deleted?: boolean;
  text: string;
  likes?: number;
  my_vote?: number;
}

export interface NewsArticleOptions {
  include_comments?: boolean;
  max_comments?: number;
  max_text_length?: number;
}

export interface NewsArticleResult {
  article_id: number;
  title: string;
  url: string;
  lead?: string;
  published_at?: string;
  author?: string;
  author_id?: number;
  source?: string;
  source_url?: string;
  comments_count?: number;
  cover_image?: string;
  tags?: string[];
  text: string;
  text_truncated?: boolean;
  text_length?: number;
  images?: ImageCandidate[];
  comments?: NewsComment[];
}
