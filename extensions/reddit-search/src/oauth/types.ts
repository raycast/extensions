export type FeedSort = "hot" | "new" | "top" | "rising" | "best";
export type CommentSort = "confidence" | "top" | "new" | "controversial" | "qa" | "old";
export type TimeRange = "hour" | "day" | "week" | "month" | "year" | "all";
export type InboxTab = "inbox" | "unread" | "comments" | "messages";
export type UserActivityTab = "overview" | "submitted" | "comments" | "saved" | "upvoted";

export interface RateLimitInfo {
  remaining: number;
  used: number;
  resetSec: number;
  updatedAt: string;
}

export interface RedditPollOption {
  id?: string;
  text: string;
  voteCount?: number;
}

export interface RedditPoll {
  options: RedditPollOption[];
  totalVoteCount?: number;
  votingEndAt?: string;
  closed?: boolean;
}

export interface RedditPost {
  id: string;
  fullname: string;
  subreddit: string;
  title: string;
  author: string;
  score?: number;
  upvoteRatio?: number;
  numComments?: number;
  createdAt?: string;
  permalink: string;
  url?: string;
  domain?: string;
  flair?: string;
  authorFlair?: string;
  distinguished?: string;
  isSelf?: boolean;
  isVideo?: boolean;
  isGallery?: boolean;
  nsfw?: boolean;
  spoiler?: boolean;
  stickied?: boolean;
  locked?: boolean;
  archived?: boolean;
  saved?: boolean;
  voted?: "up" | "down";
  selftext?: string;
  thumbnail?: string;
  images?: string[];
  videoUrl?: string;
  videoDuration?: number;
  poll?: RedditPoll;
  crosspostParent?: {
    subreddit: string;
    title: string;
    author: string;
    permalink: string;
    score?: number;
    numComments?: number;
  };
  source?: "oauth" | "rss";
}

export interface MoreCommentsStub {
  id: string;
  parentId: string;
  count: number;
  depth: number;
  childrenIds: string[];
  isContinueThread?: boolean;
}

export interface RedditComment {
  id: string;
  fullname: string;
  parentId?: string;
  author: string;
  score?: number;
  createdAt?: string;
  body: string;
  depth: number;
  subreddit?: string;
  linkId?: string;
  linkTitle?: string;
  permalink?: string;
  isSubmitter?: boolean;
  stickied?: boolean;
  distinguished?: string;
  authorFlair?: string;
  voted?: "up" | "down";
  saved?: boolean;
  editedAt?: string;
  replies: RedditComment[];
  moreCount?: number;
}

export interface RedditCommentTree {
  commentCount: number;
  comments: RedditComment[];
  moreStubs: MoreCommentsStub[];
  truncated?: boolean;
}

export interface RedditPostThread {
  post: RedditPost;
  comments: RedditComment[];
  moreStubs: MoreCommentsStub[];
  commentCount: number;
  sort: CommentSort;
  source: "oauth" | "rss";
}

export interface RedditSubreddit {
  id?: string;
  fullname?: string;
  name: string;
  prefixed: string;
  title?: string;
  url: string;
  subscribers?: number;
  activeUsers?: number;
  publicDescription?: string;
  description?: string;
  createdAt?: string;
  nsfw?: boolean;
  quarantine?: boolean;
  subredditType?: string;
  subscribed?: boolean;
  isModerator?: boolean;
  icon?: string;
}

export interface RedditUser {
  id?: string;
  fullname?: string;
  username: string;
  displayName?: string;
  url: string;
  createdAt?: string;
  totalKarma?: number;
  postKarma?: number;
  commentKarma?: number;
  bio?: string;
  nsfw?: boolean;
  isMod?: boolean;
  isEmployee?: boolean;
  verified?: boolean;
  hasVerifiedEmail?: boolean;
  suspended?: boolean;
  inboxCount?: number;
  hasMail?: boolean;
  avatar?: string;
}

export interface RedditActivityItem {
  kind: "post" | "comment";
  post?: RedditPost;
  comment?: RedditComment;
}

export interface RedditMessage {
  id: string;
  fullname: string;
  type?: string;
  author?: string;
  dest?: string;
  subject?: string;
  body: string;
  createdAt?: string;
  unread: boolean;
  wasComment: boolean;
  subreddit?: string;
  linkTitle?: string;
  score?: number;
  parentId?: string;
  context?: string;
  distinguished?: string;
}

export interface RedditOAuthStatus {
  hasClientId: boolean;
  signedIn: boolean;
  verified: boolean;
  hasRefreshToken: boolean;
  isExpired: boolean;
  expiresAt?: string;
  expiresInSec?: number;
  scopes: string[];
  username?: string;
  userId?: string;
  totalKarma?: number;
  postKarma?: number;
  commentKarma?: number;
  inboxCount?: number;
  hasMail?: boolean;
  isMod?: boolean;
  hasVerifiedEmail?: boolean;
  accountCreatedAt?: string;
  rateLimit?: RateLimitInfo;
  verificationError?: string;
}

export interface PaginatedListing<T> {
  items: T[];
  after?: string;
  hasMore: boolean;
  source: "oauth" | "rss";
}
