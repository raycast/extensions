import type {
  MoreCommentsStub,
  RedditComment,
  RedditCommentTree,
  RedditMessage,
  RedditPoll,
  RedditPost,
  RedditSubreddit,
  RedditUser,
} from "./types";
import { absolutizeRedditUrl, decodeHtmlEntities, urlsReferToSameRedditPath } from "./urls";

const ALLOWED_IMAGE_HOSTS = new Set([
  "i.redd.it",
  "preview.redd.it",
  "external-preview.redd.it",
  "i.imgur.com",
  "styles.redditmedia.com",
  "b.thumbs.redditmedia.com",
  "a.thumbs.redditmedia.com",
]);

const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|gif)(?:$|[?#])/i;
const REDDIT_MEDIA_ID_RE = /(?:-v0-)?([a-z0-9]{10,16})\.(?:jpe?g|png|webp|gif)/i;
const GALLERY_MEDIA_ID_RE = /^[a-z0-9]{10,16}$/i;
const IMAGE_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

type JsonRecord = Record<string, unknown>;

function asRecord(val: unknown): JsonRecord | null {
  return val && typeof val === "object" && !Array.isArray(val) ? (val as JsonRecord) : null;
}

function unwrapThing(raw: unknown): { kind?: string; data: JsonRecord } | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const inner = asRecord(rec.data);
  if (typeof rec.kind === "string" && inner) {
    return { kind: rec.kind, data: inner };
  }
  return { data: rec };
}

function toIsoUtc(epochSec: unknown): string | undefined {
  const n = typeof epochSec === "number" ? epochSec : Number(epochSec);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return new Date(n * 1000).toISOString();
}

function cleanStr(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const s = decodeHtmlEntities(val).trim();
  return s || undefined;
}

function normalizeImageUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const decoded = decodeHtmlEntities(rawUrl).trim();
  if (!decoded) return null;
  try {
    const u = new URL(decoded);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!ALLOWED_IMAGE_HOSTS.has(u.hostname.toLowerCase())) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function getCanonicalMediaKey(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    if (host === "i.redd.it" || host === "preview.redd.it") {
      const m = u.pathname.match(REDDIT_MEDIA_ID_RE);
      if (m) return `reddit:${m[1].toLowerCase()}`;
    }
    return `url:${u.toString()}`;
  } catch {
    return `url:${urlStr}`;
  }
}

function imageQualityScore(urlStr: string): number {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    if (host === "i.redd.it") return 1_000_000;
    if (host === "preview.redd.it") {
      const w = Number(u.searchParams.get("width"));
      return Number.isFinite(w) && w > 0 ? w : 500_000;
    }
    if (host === "external-preview.redd.it") {
      const w = Number(u.searchParams.get("width"));
      return Number.isFinite(w) && w > 0 ? Math.min(w, 40_000) : 50_000;
    }
    return 10_000;
  } catch {
    return 0;
  }
}

export function dedupeImageUrls(urls: string[]): string[] {
  const orderedKeys: string[] = [];
  const bestByKey = new Map<string, { url: string; score: number }>();

  for (const raw of urls) {
    if (typeof raw !== "string") continue;
    const clean = decodeHtmlEntities(raw).trim();
    if (!clean) continue;
    const key = getCanonicalMediaKey(clean);
    const score = imageQualityScore(clean);
    const existing = bestByKey.get(key);
    if (!existing) {
      orderedKeys.push(key);
      bestByKey.set(key, { url: clean, score });
    } else if (score > existing.score) {
      bestByKey.set(key, { url: clean, score });
    }
  }

  return orderedKeys.map((k) => bestByKey.get(k)!.url);
}

/** Extracts safe, deduplicated CDN image URLs from a Reddit post object. */
export function extractPostImageUrls(raw: unknown): string[] {
  const unwrapped = unwrapThing(raw);
  if (!unwrapped) return [];
  const d = unwrapped.data;
  const out: string[] = [];

  const directUrl = normalizeImageUrl(d.url_overridden_by_dest ?? d.url);
  if (directUrl && IMAGE_EXT_RE.test(directUrl)) {
    out.push(directUrl);
  }

  // Gallery items via gallery_data + media_metadata
  const galleryData = asRecord(d.gallery_data);
  const mediaMetadata = asRecord(d.media_metadata);
  if (galleryData && Array.isArray(galleryData.items) && mediaMetadata) {
    for (const item of galleryData.items) {
      const itemRec = asRecord(item);
      if (!itemRec || itemRec.is_deleted) continue;
      const mediaId = typeof itemRec.media_id === "string" ? itemRec.media_id : "";
      if (!mediaId) continue;
      const entry = asRecord(mediaMetadata[mediaId]);
      if (!entry || (entry.status && entry.status !== "valid")) continue;
      const source = asRecord(entry.s);
      const sourceUrl = normalizeImageUrl(source?.u ?? source?.gif);
      if (sourceUrl) {
        out.push(sourceUrl);
      } else if (GALLERY_MEDIA_ID_RE.test(mediaId) && typeof entry.m === "string") {
        const ext = IMAGE_MIME_TO_EXT[entry.m.toLowerCase()];
        if (ext) out.push(`https://i.redd.it/${mediaId}.${ext}`);
      }
    }
  }

  // Preview images fallback
  const preview = asRecord(d.preview);
  if (preview && Array.isArray(preview.images)) {
    for (const img of preview.images) {
      const imgRec = asRecord(img);
      const source = asRecord(imgRec?.source);
      const srcUrl = normalizeImageUrl(source?.url);
      if (srcUrl) out.push(srcUrl);
    }
  }

  return dedupeImageUrls(out);
}

/** Detects promoted / sponsored posts across OAuth, JSON, and Shreddit shapes. */
export function isPromotedPost(raw: unknown): boolean {
  const unwrapped = unwrapThing(raw);
  if (!unwrapped) return false;
  const d = unwrapped.data;
  return Boolean(
    d.promoted ||
    d.is_promoted ||
    d.is_ad ||
    d.ad_business ||
    d.promoted_by ||
    d.ad_supplementary_text_md ||
    d.ad_promoted_user_posts,
  );
}

/** Parses a Reddit `t3` post listing item into a strongly-typed `RedditPost`. */
export function parsePost(raw: unknown, depth = 0): RedditPost | null {
  const unwrapped = unwrapThing(raw);
  if (!unwrapped) return null;
  if (unwrapped.kind && unwrapped.kind !== "t3") return null;
  const d = unwrapped.data;

  const id = typeof d.id === "string" ? d.id.trim() : "";
  if (!id) return null;
  const fullname = typeof d.name === "string" && d.name.trim() ? d.name.trim() : `t3_${id}`;
  const subreddit = typeof d.subreddit === "string" && d.subreddit.trim() ? d.subreddit.trim() : "unknown";
  const title = cleanStr(d.title) ?? "(Untitled post)";
  const author = typeof d.author === "string" && d.author.trim() ? d.author.trim() : "[deleted]";
  const score = typeof d.score === "number" && Number.isFinite(d.score) ? d.score : 0;
  const numComments = typeof d.num_comments === "number" && Number.isFinite(d.num_comments) ? d.num_comments : 0;
  const permalink =
    typeof d.permalink === "string" && d.permalink.trim()
      ? absolutizeRedditUrl(d.permalink)
      : `https://www.reddit.com/comments/${id}/`;

  const rawUrl = cleanStr(d.url_overridden_by_dest ?? d.url);
  const sameAsPermalink = Boolean(rawUrl && urlsReferToSameRedditPath(rawUrl, permalink));
  const externalUrl = rawUrl && !sameAsPermalink ? rawUrl : undefined;

  const rawDomain = typeof d.domain === "string" ? d.domain.trim() : "";
  const domain = rawDomain && !rawDomain.startsWith("self.") ? rawDomain : undefined;

  const images = extractPostImageUrls(d);
  const thumb = normalizeImageUrl(d.thumbnail);

  const secureMedia = asRecord(d.secure_media);
  const media = asRecord(d.media);
  const rv = asRecord(secureMedia?.reddit_video) ?? asRecord(media?.reddit_video);
  const videoUrl = typeof rv?.fallback_url === "string" ? decodeHtmlEntities(rv.fallback_url) : undefined;
  const videoDuration = typeof rv?.duration === "number" && Number.isFinite(rv.duration) ? rv.duration : undefined;

  let poll: RedditPoll | undefined;
  const pollData = asRecord(d.poll_data);
  if (pollData && Array.isArray(pollData.options)) {
    const options = pollData.options
      .map((o) => asRecord(o))
      .filter((o): o is JsonRecord => o !== null)
      .map((o) => ({
        ...(o.id !== undefined ? { id: String(o.id) } : {}),
        text: cleanStr(o.text) ?? "",
        ...(typeof o.vote_count === "number" ? { voteCount: o.vote_count } : {}),
      }));
    if (options.length > 0) {
      const endRaw = Number(pollData.voting_end_timestamp);
      const endMs = Number.isFinite(endRaw) && endRaw > 0 ? (endRaw > 1e11 ? endRaw : endRaw * 1000) : undefined;
      poll = {
        options,
        ...(typeof pollData.total_vote_count === "number" ? { totalVoteCount: pollData.total_vote_count } : {}),
        ...(endMs !== undefined ? { votingEndAt: new Date(endMs).toISOString(), closed: endMs <= Date.now() } : {}),
      };
    }
  }

  let crosspostParent: RedditPost["crosspostParent"];
  if (depth < 1 && Array.isArray(d.crosspost_parent_list) && d.crosspost_parent_list.length > 0) {
    const parent = parsePost(d.crosspost_parent_list[0], depth + 1);
    if (parent) {
      crosspostParent = {
        subreddit: parent.subreddit,
        title: parent.title,
        author: parent.author,
        permalink: parent.permalink,
        score: parent.score,
        numComments: parent.numComments,
      };
    }
  }

  const selftext =
    typeof d.selftext === "string" && d.selftext.trim() ? decodeHtmlEntities(d.selftext).trim() : undefined;

  return {
    id,
    fullname,
    subreddit,
    title,
    author,
    score,
    ...(typeof d.upvote_ratio === "number" && Number.isFinite(d.upvote_ratio)
      ? { upvoteRatio: Math.round(d.upvote_ratio * 100) / 100 }
      : {}),
    numComments,
    createdAt: toIsoUtc(d.created_utc),
    permalink,
    ...(externalUrl ? { url: externalUrl } : {}),
    ...(domain ? { domain } : {}),
    ...(cleanStr(d.link_flair_text) ? { flair: cleanStr(d.link_flair_text) } : {}),
    ...(cleanStr(d.author_flair_text) ? { authorFlair: cleanStr(d.author_flair_text) } : {}),
    ...(typeof d.distinguished === "string" && d.distinguished ? { distinguished: d.distinguished } : {}),
    ...(d.is_self ? { isSelf: true } : {}),
    ...(d.is_video ? { isVideo: true } : {}),
    ...(d.is_gallery ? { isGallery: true } : {}),
    ...(d.over_18 ? { nsfw: true } : {}),
    ...(d.spoiler ? { spoiler: true } : {}),
    ...(d.stickied ? { stickied: true } : {}),
    ...(d.locked ? { locked: true } : {}),
    ...(d.archived ? { archived: true } : {}),
    ...(d.saved ? { saved: true } : {}),
    ...(d.likes === true ? { voted: "up" as const } : d.likes === false ? { voted: "down" as const } : {}),
    ...(selftext ? { selftext } : {}),
    ...(thumb ? { thumbnail: thumb } : {}),
    ...(images.length > 0 ? { images } : {}),
    ...(videoUrl ? { videoUrl } : {}),
    ...(videoDuration !== undefined ? { videoDuration } : {}),
    ...(poll ? { poll } : {}),
    ...(crosspostParent ? { crosspostParent } : {}),
  };
}

/** Parses an array of Reddit Listing children, filtering promoted posts and optionally NSFW posts. */
export function parsePostList(
  children: unknown[],
  opts?: { includeNsfw?: boolean; includePromoted?: boolean },
): RedditPost[] {
  const includeNsfw = opts?.includeNsfw ?? true;
  const includePromoted = opts?.includePromoted ?? false;
  const out: RedditPost[] = [];
  const seen = new Set<string>();

  for (const child of children || []) {
    if (!includePromoted && isPromotedPost(child)) continue;
    const post = parsePost(child);
    if (!post) continue;
    if (!includeNsfw && post.nsfw) continue;
    if (seen.has(post.fullname)) continue;
    seen.add(post.fullname);
    out.push(post);
  }
  return out;
}

/** Parses a single Reddit `t1` comment object. */
export function parseComment(raw: unknown, depthOverride?: number): RedditComment | null {
  const unwrapped = unwrapThing(raw);
  if (!unwrapped) return null;
  if (unwrapped.kind && unwrapped.kind !== "t1") return null;
  const d = unwrapped.data;
  if (typeof d.id !== "string" || !d.id.trim()) return null;

  const id = d.id.trim();
  const fullname = typeof d.name === "string" && d.name.trim() ? d.name.trim() : `t1_${id}`;
  const body = typeof d.body === "string" ? decodeHtmlEntities(d.body).trim() : "";
  const depth =
    depthOverride !== undefined ? depthOverride : typeof d.depth === "number" && Number.isFinite(d.depth) ? d.depth : 0;

  return {
    id,
    fullname,
    ...(typeof d.parent_id === "string" && d.parent_id ? { parentId: d.parent_id } : {}),
    author: typeof d.author === "string" && d.author.trim() ? d.author.trim() : "[deleted]",
    score: typeof d.score === "number" && Number.isFinite(d.score) ? d.score : 0,
    createdAt: toIsoUtc(d.created_utc),
    body,
    depth,
    ...(typeof d.subreddit === "string" && d.subreddit ? { subreddit: d.subreddit } : {}),
    ...(typeof d.link_id === "string" && d.link_id ? { linkId: d.link_id } : {}),
    ...(cleanStr(d.link_title) ? { linkTitle: cleanStr(d.link_title) } : {}),
    ...(typeof d.permalink === "string" && d.permalink ? { permalink: absolutizeRedditUrl(d.permalink) } : {}),
    ...(d.is_submitter ? { isSubmitter: true } : {}),
    ...(d.stickied ? { stickied: true } : {}),
    ...(typeof d.distinguished === "string" && d.distinguished ? { distinguished: d.distinguished } : {}),
    ...(cleanStr(d.author_flair_text) ? { authorFlair: cleanStr(d.author_flair_text) } : {}),
    ...(d.likes === true ? { voted: "up" as const } : d.likes === false ? { voted: "down" as const } : {}),
    ...(d.saved ? { saved: true } : {}),
    ...(typeof d.edited === "number" && d.edited > 0 ? { editedAt: toIsoUtc(d.edited) } : {}),
    replies: [],
  };
}

export function countCommentsRecursive(nodes: RedditComment[]): number {
  let total = 0;
  for (const node of nodes) {
    total += 1;
    if (node.replies.length > 0) {
      total += countCommentsRecursive(node.replies);
    }
  }
  return total;
}

export function rebaseCommentDepths(nodes: RedditComment[], baseDepth: number): void {
  const depth = Math.max(0, Math.floor(baseDepth));
  for (const node of nodes) {
    node.depth = depth;
    if (node.replies.length > 0) {
      rebaseCommentDepths(node.replies, depth + 1);
    }
  }
}

/** Recursively parses a Reddit comment tree while preserving all `more` stubs for Load More expansion. */
export function parseCommentTree(
  children: unknown[],
  opts?: { maxDepth?: number; maxComments?: number },
): RedditCommentTree {
  const maxDepth = opts?.maxDepth !== undefined && opts.maxDepth >= 0 ? opts.maxDepth : undefined;
  const maxComments = opts?.maxComments !== undefined && opts.maxComments > 0 ? opts.maxComments : undefined;

  const moreStubs: MoreCommentsStub[] = [];
  let count = 0;
  let truncated = false;

  const pushMoreStub = (md: JsonRecord, fallbackDepth: number, fallbackParentId = ""): number => {
    const childIds = Array.isArray(md.children) ? md.children.map(String).filter(Boolean) : [];
    const stubCount = typeof md.count === "number" ? md.count : childIds.length;
    const isContinueThread = stubCount === 0 && childIds.length === 0;
    moreStubs.push({
      id: String(md.id ?? "_"),
      parentId: String(md.parent_id ?? fallbackParentId),
      count: stubCount,
      depth: typeof md.depth === "number" ? md.depth : fallbackDepth,
      childrenIds: childIds,
      ...(isContinueThread ? { isContinueThread: true } : {}),
    });
    return Math.max(stubCount, childIds.length, isContinueThread ? 1 : 0);
  };

  const walk = (nodes: unknown[], currentDepth: number): { comments: RedditComment[]; moreCount: number } => {
    const comments: RedditComment[] = [];
    let moreCount = 0;

    for (const rawNode of nodes || []) {
      const node = asRecord(rawNode);
      if (!node) continue;

      if (node.kind === "more") {
        const md = asRecord(node.data);
        if (md) moreCount += pushMoreStub(md, currentDepth);
        continue;
      }

      if (typeof node.kind === "string" && node.kind !== "t1") continue;

      if (maxComments !== undefined && count >= maxComments) {
        truncated = true;
        continue;
      }

      const d = node.kind === "t1" ? asRecord(node.data) : node;
      if (!d) continue;
      const nodeDepth = typeof d.depth === "number" ? d.depth : currentDepth;
      const formatted = parseComment(node, nodeDepth);
      if (!formatted) continue;
      count += 1;

      const repliesRec = asRecord(d.replies);
      const repliesData = asRecord(repliesRec?.data);
      const replyChildren = Array.isArray(repliesData?.children) ? repliesData.children : [];

      if (replyChildren.length > 0) {
        if (maxDepth !== undefined && nodeDepth >= maxDepth) {
          truncated = true;
          let hiddenCount = 0;
          for (const rawRc of replyChildren) {
            const rc = asRecord(rawRc);
            if (!rc) continue;
            if (rc.kind === "more") {
              const md = asRecord(rc.data);
              if (md) hiddenCount += pushMoreStub(md, nodeDepth + 1, formatted.fullname);
            } else if (!rc.kind || rc.kind === "t1") {
              hiddenCount += 1;
            }
          }
          if (hiddenCount > 0) formatted.moreCount = hiddenCount;
        } else {
          const sub = walk(replyChildren, nodeDepth + 1);
          formatted.replies = sub.comments;
          if (sub.moreCount > 0) formatted.moreCount = sub.moreCount;
        }
      }

      comments.push(formatted);
    }

    return { comments, moreCount };
  };

  const root = walk(children || [], 0);
  return {
    commentCount: count,
    comments: root.comments,
    moreStubs,
    ...(truncated ? { truncated: true } : {}),
  };
}

/** Flattens a nested comment tree into DFS display order. */
export function flattenCommentTree(comments: RedditComment[]): RedditComment[] {
  const out: RedditComment[] = [];
  const visit = (nodes: RedditComment[]) => {
    for (const node of nodes) {
      out.push(node);
      if (node.replies.length > 0) {
        visit(node.replies);
      }
    }
  };
  visit(comments);
  return out;
}

function cloneCommentTree(nodes: RedditComment[], byFullname: Map<string, RedditComment>): RedditComment[] {
  return nodes.map((node) => {
    const cloned: RedditComment = {
      ...node,
      replies: [],
    };
    byFullname.set(cloned.fullname, cloned);
    if (node.replies.length > 0) {
      cloned.replies = cloneCommentTree(node.replies, byFullname);
    }
    return cloned;
  });
}

function registerCommentSubtree(node: RedditComment, byFullname: Map<string, RedditComment>): void {
  byFullname.set(node.fullname, node);
  for (const child of node.replies) {
    registerCommentSubtree(child, byFullname);
  }
}

function mergeRepliesIntoExisting(
  target: RedditComment,
  incomingReplies: RedditComment[],
  byFullname: Map<string, RedditComment>,
): void {
  for (const child of incomingReplies) {
    const existing = byFullname.get(child.fullname);
    if (existing) {
      if (child.replies.length > 0) {
        mergeRepliesIntoExisting(existing, child.replies, byFullname);
      }
      continue;
    }
    const childClone = cloneCommentTree([child], new Map())[0];
    rebaseCommentDepths([childClone], target.depth + 1);
    target.replies.push(childClone);
    registerCommentSubtree(childClone, byFullname);
  }
}

/**
 * Merges expanded comment subtrees into their matching `parentId` positions inside `baseTree`
 * instead of appending replies to the end of the thread.
 */
export function mergeExpandedComments(baseTree: RedditComment[], expanded: RedditComment[]): RedditComment[] {
  if (expanded.length === 0) return baseTree;

  const byFullname = new Map<string, RedditComment>();
  const roots = cloneCommentTree(baseTree, byFullname);

  let pending = [...expanded];
  // Multi-pass attachment handles expanded replies whose parent arrived in the same batch.
  let madeProgress = true;
  while (pending.length > 0 && madeProgress) {
    madeProgress = false;
    const deferred: RedditComment[] = [];

    for (const node of pending) {
      const existing = byFullname.get(node.fullname);
      if (existing) {
        if (node.replies.length > 0) {
          mergeRepliesIntoExisting(existing, node.replies, byFullname);
        }
        madeProgress = true;
        continue;
      }

      const parentId = node.parentId?.trim();
      if (parentId && parentId.startsWith("t1_")) {
        const parent = byFullname.get(parentId);
        if (parent) {
          const cloned = cloneCommentTree([node], new Map())[0];
          rebaseCommentDepths([cloned], parent.depth + 1);
          parent.replies.push(cloned);
          registerCommentSubtree(cloned, byFullname);
          madeProgress = true;
          continue;
        }
        deferred.push(node);
        continue;
      }

      const cloned = cloneCommentTree([node], new Map())[0];
      rebaseCommentDepths([cloned], 0);
      roots.push(cloned);
      registerCommentSubtree(cloned, byFullname);
      madeProgress = true;
    }

    pending = deferred;
  }

  // Any remaining orphan comment whose ancestor wasn't in the initial tree appends cleanly at its existing depth.
  for (const orphan of pending) {
    if (byFullname.has(orphan.fullname)) continue;
    const cloned = cloneCommentTree([orphan], new Map())[0];
    roots.push(cloned);
    registerCommentSubtree(cloned, byFullname);
  }

  return roots;
}

/** Parses a Reddit `t5` subreddit listing item. */
export function parseSubreddit(raw: unknown): RedditSubreddit | null {
  const unwrapped = unwrapThing(raw);
  if (!unwrapped) return null;
  const d = unwrapped.data;
  const name = typeof d.display_name === "string" ? d.display_name.trim() : "";
  if (!name) return null;

  return {
    ...(typeof d.id === "string" && d.id ? { id: d.id } : {}),
    ...(typeof d.name === "string" && d.name ? { fullname: d.name } : {}),
    name,
    prefixed:
      typeof d.display_name_prefixed === "string" && d.display_name_prefixed ? d.display_name_prefixed : `r/${name}`,
    ...(cleanStr(d.title) ? { title: cleanStr(d.title) } : {}),
    url: `https://www.reddit.com/r/${name}/`,
    ...(typeof d.subscribers === "number" && Number.isFinite(d.subscribers) ? { subscribers: d.subscribers } : {}),
    ...(typeof d.accounts_active === "number" && Number.isFinite(d.accounts_active)
      ? { activeUsers: d.accounts_active }
      : {}),
    ...(cleanStr(d.public_description) ? { publicDescription: cleanStr(d.public_description) } : {}),
    ...(cleanStr(d.description) ? { description: cleanStr(d.description) } : {}),
    ...(toIsoUtc(d.created_utc) ? { createdAt: toIsoUtc(d.created_utc) } : {}),
    ...(d.over18 ? { nsfw: true } : {}),
    ...(d.quarantine ? { quarantine: true } : {}),
    ...(typeof d.subreddit_type === "string" && d.subreddit_type.trim()
      ? { subredditType: d.subreddit_type.trim().toLowerCase() }
      : {}),
    ...(d.user_is_subscriber ? { subscribed: true } : {}),
    ...(d.user_is_moderator ? { isModerator: true } : {}),
    ...(normalizeImageUrl(d.community_icon ?? d.icon_img)
      ? { icon: normalizeImageUrl(d.community_icon ?? d.icon_img) ?? undefined }
      : {}),
  };
}

/** Parses a Reddit `t2` user profile or `/api/v1/me` response. */
export function parseUser(raw: unknown): RedditUser | null {
  const unwrapped = unwrapThing(raw);
  if (!unwrapped) return null;
  const d = unwrapped.data;
  const username = typeof d.name === "string" ? d.name.trim() : "";
  if (!username) return null;

  const id = typeof d.id === "string" && d.id.trim() ? d.id.trim() : undefined;
  const sub = asRecord(d.subreddit);
  const subTitle = cleanStr(sub?.title);
  const postKarma = typeof d.link_karma === "number" ? d.link_karma : undefined;
  const commentKarma = typeof d.comment_karma === "number" ? d.comment_karma : undefined;
  const totalKarma =
    typeof d.total_karma === "number"
      ? d.total_karma
      : postKarma !== undefined || commentKarma !== undefined
        ? (postKarma ?? 0) + (commentKarma ?? 0)
        : undefined;

  return {
    ...(id ? { id, fullname: id.startsWith("t2_") ? id : `t2_${id}` } : {}),
    username,
    ...(subTitle && subTitle !== username ? { displayName: subTitle } : {}),
    url: `https://www.reddit.com/user/${username}`,
    ...(toIsoUtc(d.created_utc) ? { createdAt: toIsoUtc(d.created_utc) } : {}),
    ...(totalKarma !== undefined ? { totalKarma } : {}),
    ...(postKarma !== undefined ? { postKarma } : {}),
    ...(commentKarma !== undefined ? { commentKarma } : {}),
    ...(cleanStr(sub?.public_description) ? { bio: cleanStr(sub?.public_description) } : {}),
    ...(d.over_18 || sub?.over_18 ? { nsfw: true } : {}),
    ...(d.is_mod ? { isMod: true } : {}),
    ...(d.is_employee ? { isEmployee: true } : {}),
    ...(d.verified ? { verified: true } : {}),
    ...(d.has_verified_email ? { hasVerifiedEmail: true } : {}),
    ...(d.is_suspended ? { suspended: true } : {}),
    ...(typeof d.inbox_count === "number" ? { inboxCount: d.inbox_count } : {}),
    ...(d.has_mail ? { hasMail: true } : {}),
    ...(normalizeImageUrl(d.snoovatar_img ?? d.icon_img)
      ? { avatar: normalizeImageUrl(d.snoovatar_img ?? d.icon_img) ?? undefined }
      : {}),
  };
}

/** Parses a legacy Reddit inbox message or comment reply (`t1` / `t4`). */
export function parseMessage(raw: unknown): RedditMessage | null {
  const unwrapped = unwrapThing(raw);
  if (!unwrapped) return null;
  const d = unwrapped.data;
  const id = typeof d.id === "string" && d.id.trim() ? d.id.trim() : "";
  if (!id) return null;

  const wasComment = Boolean(d.was_comment);
  const kind = unwrapped.kind || (wasComment ? "t1" : "t4");
  const fullname = typeof d.name === "string" && d.name.trim() ? d.name.trim() : `${kind}_${id}`;
  const body = typeof d.body === "string" ? decodeHtmlEntities(d.body).trim() : "";

  return {
    id,
    fullname,
    source: "legacy",
    ...(typeof d.type === "string" && d.type ? { type: d.type } : {}),
    ...(typeof d.author === "string" && d.author ? { author: d.author } : {}),
    ...(typeof d.dest === "string" && d.dest ? { dest: d.dest } : {}),
    ...(cleanStr(d.subject) ? { subject: cleanStr(d.subject) } : {}),
    body,
    ...(toIsoUtc(d.created_utc) ? { createdAt: toIsoUtc(d.created_utc) } : {}),
    unread: d.new === true,
    wasComment,
    ...(typeof d.subreddit === "string" && d.subreddit ? { subreddit: d.subreddit } : {}),
    ...(cleanStr(d.link_title) ? { linkTitle: cleanStr(d.link_title) } : {}),
    ...(wasComment && typeof d.score === "number" ? { score: d.score } : {}),
    ...(typeof d.parent_id === "string" && d.parent_id ? { parentId: d.parent_id } : {}),
    ...(typeof d.context === "string" && d.context ? { context: absolutizeRedditUrl(d.context) } : {}),
    ...(typeof d.distinguished === "string" && d.distinguished ? { distinguished: d.distinguished } : {}),
  };
}

/** Parses a modern Shreddit GraphQL `NotificationInboxFeedV2` notification edge. */
export function parseModernNotification(edge: unknown): RedditMessage | null {
  const edgeRec = asRecord(edge);
  const node = asRecord(edgeRec?.node) ?? edgeRec;
  if (!node) return null;

  const id = typeof node.id === "string" && node.id.trim() ? node.id.trim() : "";
  if (!id) return null;

  const title = cleanStr(node.title) ?? cleanStr(asRecord(node.title)?.text) ?? "";
  const body = cleanStr(node.body) ?? cleanStr(asRecord(node.body)?.text) ?? "";
  const actionUrl = typeof node.actionUrl === "string" ? absolutizeRedditUrl(node.actionUrl) : undefined;
  const createdRaw = typeof node.createdAt === "string" ? node.createdAt : undefined;
  const createdMs = createdRaw ? Date.parse(createdRaw) : NaN;
  const createdAt = Number.isFinite(createdMs) ? new Date(createdMs).toISOString() : undefined;

  const state = typeof node.state === "string" ? node.state.toUpperCase() : "";
  const unread = state === "UNREAD" || state === "NEW" || node.isRead === false;
  const subMatch = actionUrl?.match(/\/r\/([^/]+)\//i);
  const wasComment = Boolean(actionUrl && /\/comments\//i.test(actionUrl));

  return {
    id,
    fullname: id,
    source: "bell",
    type: typeof node.type === "string" ? node.type : "notification",
    subject: title || "Notification",
    body: body || title || "",
    ...(createdAt ? { createdAt } : {}),
    unread,
    wasComment,
    ...(subMatch?.[1] ? { subreddit: subMatch[1] } : {}),
    ...(actionUrl ? { context: actionUrl } : {}),
  };
}

// ── Pure-TS Shreddit HTML Partial Parsers (for authenticated `new` feeds & search) ──

function parseHtmlAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z0-9_:@-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(attrText)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? match[4];
    attrs[key] = rawVal !== undefined ? decodeHtmlEntities(rawVal) : "true";
  }
  return attrs;
}

export function parseCompactNumber(raw: string | undefined | null): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned) return undefined;
  const m = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*([kmb])?$/i);
  if (!m) return undefined;
  const base = Number.parseFloat(m[1]);
  if (!Number.isFinite(base)) return undefined;
  const suffix = m[2]?.toLowerCase();
  if (suffix === "k") return Math.round(base * 1_000);
  if (suffix === "m") return Math.round(base * 1_000_000);
  if (suffix === "b") return Math.round(base * 1_000_000_000);
  return Math.round(base);
}

function toIsoTimestamp(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}

function findTagEnd(html: string, tagStart: number): number {
  const len = html.length;
  let i = tagStart + 1;
  let quote = 0;
  while (i < len) {
    const ch = html.charCodeAt(i);
    if (quote !== 0) {
      if (ch === quote) quote = 0;
    } else if (ch === 34 || ch === 39) {
      quote = ch;
    } else if (ch === 62) {
      return i + 1;
    }
    i += 1;
  }
  return len;
}

function isTagNameBoundary(ch: string | undefined): boolean {
  return !ch || ch === ">" || ch === "/" || /\s/.test(ch);
}

function extractBalancedTagInnerHtml(
  html: string,
  openTagEndIndex: number,
  tagName = "div",
): { innerHtml: string; closeEndIndex: number } {
  const target = tagName.toLowerCase();
  const targetLen = target.length;
  const len = html.length;
  let depth = 1;
  let pos = openTagEndIndex;

  while (pos < len) {
    const lt = html.indexOf("<", pos);
    if (lt === -1) break;

    if (html.startsWith("<!--", lt)) {
      const commentEnd = html.indexOf("-->", lt + 4);
      pos = commentEnd === -1 ? len : commentEnd + 3;
      continue;
    }

    const nextCh = html[lt + 1];
    if (!nextCh || !/[a-zA-Z/!]/.test(nextCh)) {
      pos = lt + 1;
      continue;
    }

    const isClose = nextCh === "/";
    const nameStart = isClose ? lt + 2 : lt + 1;
    const tagEnd = findTagEnd(html, lt);

    const candidate = html.slice(nameStart, nameStart + targetLen).toLowerCase();
    if (candidate === target && isTagNameBoundary(html[nameStart + targetLen])) {
      if (isClose) {
        depth -= 1;
        if (depth === 0) {
          return {
            innerHtml: html.slice(openTagEndIndex, lt),
            closeEndIndex: tagEnd,
          };
        }
      } else {
        const beforeClose = html.slice(Math.max(nameStart + targetLen, tagEnd - 4), tagEnd - 1).trim();
        if (!beforeClose.endsWith("/")) {
          depth += 1;
        }
      }
    }

    pos = tagEnd;
  }

  const fallbackEnd = Math.min(len, openTagEndIndex + 32_000);
  return {
    innerHtml: html.slice(openTagEndIndex, fallbackEnd),
    closeEndIndex: fallbackEnd,
  };
}

function extractTopLevelElements(
  html: string,
  tagName: string,
): Array<{ start: number; end: number; attrText: string; innerHtml: string }> {
  const target = tagName.toLowerCase();
  const targetLen = target.length;
  const len = html.length;
  const results: Array<{ start: number; end: number; attrText: string; innerHtml: string }> = [];
  let pos = 0;

  while (pos < len) {
    const lt = html.indexOf("<", pos);
    if (lt === -1) break;
    if (html.startsWith("<!--", lt)) {
      const endComment = html.indexOf("-->", lt + 4);
      pos = endComment === -1 ? len : endComment + 3;
      continue;
    }
    const candidate = html.slice(lt + 1, lt + 1 + targetLen).toLowerCase();
    if (candidate === target && isTagNameBoundary(html[lt + 1 + targetLen])) {
      const openEnd = findTagEnd(html, lt);
      const attrText = html.slice(lt + 1 + targetLen, openEnd - 1);
      if (attrText.trimEnd().endsWith("/")) {
        results.push({ start: lt, end: openEnd, attrText, innerHtml: "" });
        pos = openEnd;
      } else {
        const balanced = extractBalancedTagInnerHtml(html, openEnd, target);
        results.push({ start: lt, end: balanced.closeEndIndex, attrText, innerHtml: balanced.innerHtml });
        pos = balanced.closeEndIndex;
      }
      continue;
    }
    pos = lt + 1;
  }
  return results;
}

function htmlToPlainText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isTruthyAttr(attrs: Record<string, string>, ...keys: string[]): boolean {
  for (const k of keys) {
    const val = attrs[k];
    if (val === undefined) continue;
    const norm = val.trim().toLowerCase();
    if (norm !== "" && norm !== "false" && norm !== "0") return true;
  }
  return false;
}

function parseShredditVoteState(attrs: Record<string, string>, innerHtml: string): "up" | "down" | undefined {
  const raw = (attrs["vote-type"] ?? attrs["user-vote-type"] ?? attrs["vote-state"] ?? "").trim().toLowerCase();
  if (raw === "up" || raw === "upvote" || raw === "1") return "up";
  if (raw === "down" || raw === "downvote" || raw === "-1") return "down";

  const buttonRe = /<button\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = buttonRe.exec(innerHtml)) !== null) {
    const btnAttrs = parseHtmlAttributes(m[1]);
    if (btnAttrs["aria-pressed"]?.trim().toLowerCase() !== "true") continue;
    if ("upvote" in btnAttrs || btnAttrs["data-testid"] === "upvote-button") return "up";
    if ("downvote" in btnAttrs || btnAttrs["data-testid"] === "downvote-button") return "down";
  }
  return undefined;
}

function parseShredditSavedState(attrs: Record<string, string>, innerHtml: string): boolean {
  if (isTruthyAttr(attrs, "saved", "is-saved")) return true;
  const menuMatch = innerHtml.match(/<shreddit-post-overflow-menu\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/i);
  if (menuMatch) {
    const menuAttrs = parseHtmlAttributes(menuMatch[1]);
    if (isTruthyAttr(menuAttrs, "is-saved", "saved")) return true;
  }
  return false;
}

function extractQueryParamFromPartials(html: string, pathRe: RegExp, paramNames: string[]): string | undefined {
  const srcRe = /<(?:faceplate-partial|a)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = srcRe.exec(html)) !== null) {
    const attrs = parseHtmlAttributes(m[1]);
    const rawHref = attrs.src || attrs.href;
    if (!rawHref || !pathRe.test(rawHref)) continue;
    try {
      const parsed = new URL(rawHref, "https://www.reddit.com");
      for (const param of paramNames) {
        const val = parsed.searchParams.get(param)?.trim();
        if (val) return val;
      }
    } catch {
      // Ignore malformed partial hrefs.
    }
  }
  return undefined;
}

function parseTrackingContext(html: string): JsonRecord | null {
  const m = html.match(/data-faceplate-tracking-context\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const raw = m?.[1] ?? m?.[2];
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(decodeHtmlEntities(raw));
    return asRecord(parsed);
  } catch {
    return null;
  }
}

/** Parses `<shreddit-post>` elements from Shreddit `new` feed partial HTML. */
export function parseShredditNewFeed(
  html: string,
  opts?: { includeNsfw?: boolean; includePromoted?: boolean },
): { posts: RedditPost[]; after?: string } {
  const includeNsfw = opts?.includeNsfw ?? true;
  const includePromoted = opts?.includePromoted ?? false;

  const adBlocks = extractTopLevelElements(html, "shreddit-ad-post");
  let workingHtml = html;
  if (!includePromoted && adBlocks.length > 0) {
    const parts: string[] = [];
    let cursor = 0;
    for (const ad of adBlocks) {
      parts.push(html.slice(cursor, ad.start));
      cursor = ad.end;
    }
    parts.push(html.slice(cursor));
    workingHtml = parts.join("");
  }

  const posts: RedditPost[] = [];
  const seenIds = new Set<string>();
  const postBlocks = extractTopLevelElements(workingHtml, "shreddit-post");

  for (const pb of postBlocks) {
    const attrs = parseHtmlAttributes(pb.attrText);
    const isAd = isTruthyAttr(attrs, "is-promoted", "is-ad", "promoted");
    if (isAd && !includePromoted) continue;

    const rawId = attrs.id || attrs["post-id"] || "";
    const fullname = rawId.startsWith("t3_") ? rawId.toLowerCase() : rawId ? `t3_${rawId.toLowerCase()}` : "";
    const id = fullname ? fullname.slice(3) : "";
    if (!id || seenIds.has(fullname)) continue;

    const nsfw = isTruthyAttr(attrs, "nsfw", "is-nsfw", "over-18");
    if (nsfw && !includeNsfw) continue;

    seenIds.add(fullname);
    const subreddit =
      attrs["subreddit-name"] ||
      (attrs["subreddit-prefixed-name"] ? attrs["subreddit-prefixed-name"].replace(/^r\//i, "") : "unknown");

    let title = (attrs["post-title"] ?? "").trim();
    if (!title) {
      const slotTitle = pb.innerHtml.match(
        /<(?:a|h[1-6]|div|span)\b(?:"[^"]*"|'[^']*'|[^>"'])*slot\s*=\s*["']title["'](?:"[^"]*"|'[^']*'|[^>"'])*>([\s\S]*?)<\/(?:a|h[1-6]|div|span)>/i,
      );
      if (slotTitle) title = htmlToPlainText(slotTitle[1]);
    }

    const permalink = attrs.permalink ? absolutizeRedditUrl(attrs.permalink) : `https://www.reddit.com/comments/${id}/`;
    const contentHref = attrs["content-href"] ? absolutizeRedditUrl(attrs["content-href"]) : undefined;
    const sameAsPermalink = Boolean(contentHref && urlsReferToSameRedditPath(contentHref, permalink));
    const postType = attrs["post-type"]?.toLowerCase() || "";

    let selftext: string | undefined;
    const bodyOpen = pb.innerHtml.match(
      /<div\b(?:"[^"]*"|'[^']*'|[^>"'])*(?:slot\s*=\s*["']text-body["']|id\s*=\s*["'][^"']*-post-rtjson-content["'])(?:"[^"]*"|'[^']*'|[^>"'])*>/i,
    );
    if (bodyOpen && bodyOpen.index !== undefined) {
      const bodyHtml = extractBalancedTagInnerHtml(pb.innerHtml, bodyOpen.index + bodyOpen[0].length, "div").innerHtml;
      const bodyText = htmlToPlainText(bodyHtml);
      if (bodyText) selftext = bodyText;
    }

    const flairMatch = pb.innerHtml.match(/<shreddit-post-flair\b[^>]*>([\s\S]*?)<\/shreddit-post-flair>/i);
    const flair = flairMatch ? htmlToPlainText(flairMatch[1]) || undefined : undefined;
    const imageUrl = contentHref && IMAGE_EXT_RE.test(contentHref) ? normalizeImageUrl(contentHref) : null;
    const voted = parseShredditVoteState(attrs, pb.innerHtml);
    const saved = parseShredditSavedState(attrs, pb.innerHtml);

    posts.push({
      id,
      fullname,
      subreddit,
      title: title || "(Untitled post)",
      author: attrs.author || attrs["author-name"] || "[deleted]",
      score: parseCompactNumber(attrs.score) ?? 0,
      numComments: parseCompactNumber(attrs["comment-count"]) ?? 0,
      createdAt: toIsoTimestamp(attrs["created-timestamp"]),
      permalink,
      ...(contentHref && !sameAsPermalink ? { url: contentHref } : {}),
      ...(attrs.domain && !attrs.domain.startsWith("self.") ? { domain: attrs.domain } : {}),
      ...(flair ? { flair } : {}),
      ...(postType === "text" || postType === "self" || (!postType && sameAsPermalink) ? { isSelf: true } : {}),
      ...(postType === "video" || postType === "gif" ? { isVideo: true } : {}),
      ...(postType === "gallery" || (contentHref && /\/gallery\//i.test(contentHref)) ? { isGallery: true } : {}),
      ...(nsfw ? { nsfw: true } : {}),
      ...(isTruthyAttr(attrs, "spoiler", "is-spoiler") ? { spoiler: true } : {}),
      ...(isTruthyAttr(attrs, "stickied", "is-stickied") ? { stickied: true } : {}),
      ...(isTruthyAttr(attrs, "locked", "is-locked") ? { locked: true } : {}),
      ...(isTruthyAttr(attrs, "archived", "is-archived") ? { archived: true } : {}),
      ...(voted ? { voted } : {}),
      ...(saved ? { saved: true } : {}),
      ...(selftext ? { selftext } : {}),
      ...(imageUrl ? { images: [imageUrl] } : {}),
    });
  }

  const after = extractQueryParamFromPartials(html, /\/svc\/shreddit\/(?:community-more-posts|feeds)\//i, [
    "after",
    "cursor",
  ]);
  return { posts, ...(after ? { after } : {}) };
}

/** Parses Shreddit search HTML (`/svc/shreddit/search/?type=posts` and subreddit search). */
export function parseShredditSearchPosts(
  html: string,
  opts?: { includeNsfw?: boolean; includePromoted?: boolean },
): { posts: RedditPost[]; cursor?: string } {
  const includeNsfw = opts?.includeNsfw ?? true;
  const includePromoted = opts?.includePromoted ?? false;
  const posts: RedditPost[] = [];
  const seenIds = new Set<string>();

  const unitOpenRe =
    /<div\b(?:"[^"]*"|'[^']*'|[^>"'])*data-testid\s*=\s*["']sdui-post-unit["'](?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
  const units: Array<{ start: number; innerStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = unitOpenRe.exec(html)) !== null) {
    units.push({ start: m.index, innerStart: m.index + m[0].length });
  }

  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i];
    const balanced = extractBalancedTagInnerHtml(html, unit.innerStart, "div");
    const block = balanced.innerHtml;

    const isPromotedBlock = /promoted-credit-bar|data-ad-click-location\s*=\s*["']promoted_label["']/i.test(block);
    if (isPromotedBlock && !includePromoted) continue;

    const ctx = parseTrackingContext(block);
    const ctxPost = asRecord(ctx?.post);
    const ctxSub = asRecord(ctx?.subreddit);
    const ctxProfile = asRecord(ctx?.profile);
    const ctxAuthor = asRecord(ctx?.author);
    const ctxSearch = asRecord(ctx?.search);

    const nsfw = Boolean(ctxPost?.nsfw);
    if (nsfw && !includeNsfw) continue;

    const titleAnchor = block.match(
      /<a\b((?:"[^"]*"|'[^']*'|[^>"'])*data-testid\s*=\s*["']post-title-text["'](?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/a>/i,
    );
    const titleAnchorAttrs = titleAnchor ? parseHtmlAttributes(titleAnchor[1]) : {};

    const rawFullname =
      (typeof ctxPost?.id === "string" ? ctxPost.id : undefined) ||
      titleAnchorAttrs.id?.replace(/^search-post-title-/i, "") ||
      "";
    let fullname = rawFullname.startsWith("t3_")
      ? rawFullname.toLowerCase()
      : rawFullname
        ? `t3_${rawFullname.toLowerCase()}`
        : "";

    const rawHref =
      titleAnchorAttrs.href ||
      block.match(/href\s*=\s*["'](\/(?:r|user|u)\/[^"']+\/comments\/[a-z0-9]+[^"']*)["']/i)?.[1];
    if (!fullname && rawHref) {
      const hrefId = rawHref.match(/\/comments\/([a-z0-9]+)/i)?.[1];
      if (hrefId) fullname = `t3_${hrefId.toLowerCase()}`;
    }

    const id = fullname ? fullname.slice(3) : "";
    if (!id || seenIds.has(fullname)) continue;
    seenIds.add(fullname);

    const title =
      (typeof ctxPost?.title === "string" && ctxPost.title.trim()) ||
      (titleAnchor ? htmlToPlainText(titleAnchor[2]) : "") ||
      "(Untitled post)";
    const subreddit =
      (typeof ctxSub?.name === "string" && ctxSub.name.trim()) || rawHref?.match(/^\/r\/([^/]+)\//i)?.[1] || "unknown";
    const author =
      (typeof ctxProfile?.name === "string" && ctxProfile.name.trim()) ||
      (typeof ctxPost?.author === "string" && ctxPost.author.trim()) ||
      (typeof ctxAuthor?.name === "string" && ctxAuthor.name.trim()) ||
      "[deleted]";

    const tsTag = block.match(/<faceplate-timeago\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/i)?.[1];
    const createdAt = toIsoTimestamp(tsTag ? parseHtmlAttributes(tsTag).ts : undefined);
    const permalink = rawHref ? absolutizeRedditUrl(rawHref) : `https://www.reddit.com/comments/${id}/`;

    let score = 0;
    let numComments = 0;
    const counterOpen = block.match(
      /<div\b(?:"[^"]*"|'[^']*'|[^>"'])*data-testid\s*=\s*["']search-counter-row["'](?:"[^"]*"|'[^']*'|[^>"'])*>/i,
    );
    if (counterOpen && counterOpen.index !== undefined) {
      const counterHtml = extractBalancedTagInnerHtml(
        block,
        counterOpen.index + counterOpen[0].length,
        "div",
      ).innerHtml;
      const fpNums: number[] = [];
      const fpRe = /<faceplate-number\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
      let fm: RegExpExecArray | null;
      while ((fm = fpRe.exec(counterHtml)) !== null) {
        const numVal = parseCompactNumber(parseHtmlAttributes(fm[1]).number);
        if (numVal !== undefined) fpNums.push(numVal);
      }
      if (fpNums.length >= 1) score = fpNums[0];
      if (fpNums.length >= 2) numComments = fpNums[1];
    }

    const snippet =
      typeof ctxSearch?.snippet === "string" && ctxSearch.snippet.trim() ? ctxSearch.snippet.trim() : undefined;

    posts.push({
      id,
      fullname,
      subreddit,
      title,
      author,
      score,
      numComments,
      ...(createdAt ? { createdAt } : {}),
      permalink,
      ...(nsfw ? { nsfw: true } : {}),
      ...(ctxPost?.spoiler ? { spoiler: true } : {}),
      ...(snippet ? { snippet } : {}),
    });
  }

  const cursor = extractQueryParamFromPartials(html, /\/svc\/shreddit\/(?:r\/[^/]+\/)?search\//i, ["cursor"]);
  return { posts, ...(cursor ? { cursor } : {}) };
}
