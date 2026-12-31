export type Platform =
  "instagram" | "tiktok" | "youtube" | "linkedin" | "x" | "facebook" | "threads" | "pinterest" | "bluesky" | "discord";

export type TikTokPrivacy = "PUBLIC_TO_EVERYONE" | "FOLLOWER_OF_CREATOR" | "MUTUAL_FOLLOW_FRIENDS" | "SELF_ONLY";

export interface Account {
  id: string;
  platform: Platform;
  username: string;
  profileUrl: string | null;
  /** False when someone has to sign in to the account again. */
  isActive: boolean | null;
  groups?: string[];
  /** Pinterest only. */
  boards?: { id: string; name: string }[];
  boardsError?: string;
}

export type PostFilter = "scheduled" | "draft" | "published" | "failed";

/** One account a post goes to. */
export interface PostTarget {
  id: string;
  platform: Platform;
  snsAccountId: string;
  platformUsername: string | null;
  status: string;
  caption: string | null;
  failureReason: string | null;
  publishedAt?: string | null;
  platformMetadata?: (AccountSettings & Replies & { publishedUrl?: string }) | null;
}

export type YouTubeVisibility = "public" | "unlisted" | "private";

/** What someone chose for one account of a post, as the API keeps it. */
export interface AccountSettings {
  tiktokPostMode?: "direct" | "draft";
  privacyLevel?: TikTokPrivacy;
  disableComment?: boolean;
  visibility?: YouTubeVisibility;
  instagramVideoType?: "reel" | "story";
  boardId?: string;
  pinTitle?: string;
  destinationUrl?: string;
  madeWithAi?: boolean;
  paidPromotion?: boolean;
}

/** What goes out right under a post. */
export interface Replies {
  firstComment?: string;
  thread?: string[];
}

export interface Post {
  id: string;
  caption: string | null;
  mediaUrls: string[] | null;
  contentType: string;
  status: "draft" | "active";
  /** A draft saved without a time has its last edit here: see `hasDate`. */
  scheduledFor: string;
  platforms: PostTarget[];
  createdVia?: string | null;
  /** Drafts only, when read one by one: what it is set to post, and its time if it has one. */
  draft?: Replies & {
    snsAccountIds: string[];
    scheduledFor: string | null;
    platformCaptions?: Record<string, string>;
    platformSettings?: Record<string, AccountSettings>;
  };
  /** Drafts only, in lists. */
  hasDate?: boolean;
  /** Drafts only, in lists. */
  draftAccounts?: { id: string; platform: Platform; platformUsername: string | null }[];
}

export interface PostPage {
  posts: Post[];
  nextCursor: string | null;
}

/** What a post can have on some platforms; the others ignore it. */
export interface PostOptions {
  platformCaptions?: Record<string, string>;
  firstComment?: string;
  thread?: string[];
  tiktokPrivacy?: TikTokPrivacy;
  tiktokComments?: boolean;
  pinterestBoardId?: string;
  pinterestTitle?: string;
  pinterestLink?: string;
  youtubeVisibility?: YouTubeVisibility;
  instagramStory?: boolean;
  madeWithAi?: boolean;
  paidPromotion?: boolean;
}

export interface CreatePostInput extends PostOptions {
  accountIds: string[];
  caption: string;
  mediaUrls?: string[];
  scheduledFor?: string;
  postNow?: boolean;
  isDraft?: boolean;
}

export interface UpdatePostInput extends PostOptions {
  accountIds?: string[];
  caption?: string;
  mediaUrls?: string[];
  scheduledFor?: string;
  /** Drafts only: schedules the draft. */
  schedule?: boolean;
  postNow?: boolean;
}

export interface SavedPost {
  status: "draft" | "scheduled" | "publishing" | "uploading";
  postId?: string | null;
  draftId?: string;
  scheduledFor?: string | null;
  note?: string;
}

export interface MediaUpload {
  uploadUrl: string;
  mediaUrl: string;
}
