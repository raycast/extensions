import { XMLParser } from "fast-xml-parser";
import type {
  CommentSort,
  MoreCommentsStub,
  RedditActivityItem,
  RedditComment,
  RedditCommentTree,
  RedditMessage,
  RedditPoll,
  RedditPost,
  RedditPostThread,
  RedditSubreddit,
  RedditUser,
} from "./types";
import {
  absolutizeRedditUrl,
  decodeHtmlEntities,
  isSafeHttpUrl,
  parsePostRef,
  urlsReferToSameRedditPath,
} from "./urls";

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

/** Extracts safe, deduplicated CDN image URLs from an OAuth Reddit post object. */
export function extractPostImageUrls(raw: unknown): string[] {
  const unwrapped = unwrapThing(raw);
  if (!unwrapped) return [];
  const d = unwrapped.data;
  const out: string[] = [];

  const directUrl = normalizeImageUrl(d.url_overridden_by_dest ?? d.url);
  if (directUrl && IMAGE_EXT_RE.test(directUrl)) {
    out.push(directUrl);
  }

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

/** Detects promoted / sponsored posts in OAuth REST listings. */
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

/** Parses a Reddit `t3` OAuth JSON post object into a strongly-typed `RedditPost`. */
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
  const externalUrl = rawUrl && !sameAsPermalink && isSafeHttpUrl(rawUrl) ? rawUrl : undefined;

  const rawDomain = typeof d.domain === "string" ? d.domain.trim() : "";
  const domain = rawDomain && !rawDomain.startsWith("self.") ? rawDomain : undefined;

  const images = extractPostImageUrls(d);
  const thumb = normalizeImageUrl(d.thumbnail);

  const secureMedia = asRecord(d.secure_media);
  const media = asRecord(d.media);
  const rv = asRecord(secureMedia?.reddit_video) ?? asRecord(media?.reddit_video);
  const rawVideoUrl = typeof rv?.fallback_url === "string" ? decodeHtmlEntities(rv.fallback_url) : undefined;
  const videoUrl = rawVideoUrl && isSafeHttpUrl(rawVideoUrl) ? rawVideoUrl : undefined;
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
    source: "oauth",
  };
}

/** Parses an array of Reddit OAuth Listing children, filtering promoted and optionally NSFW posts. */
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

/** Recursively parses a Reddit OAuth comment tree while preserving all `more` stubs. */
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

/** Parses flat `things` returned by Reddit's official `POST /api/morechildren` endpoint. */
export function parseMoreChildrenThings(things: unknown[]): {
  comments: RedditComment[];
  moreStubs: MoreCommentsStub[];
} {
  const comments: RedditComment[] = [];
  const moreStubs: MoreCommentsStub[] = [];

  for (const raw of things || []) {
    const rec = asRecord(raw);
    if (!rec) continue;
    if (rec.kind === "t1") {
      const comment = parseComment(rec);
      if (comment) comments.push(comment);
    } else if (rec.kind === "more") {
      const md = asRecord(rec.data);
      if (!md) continue;
      const childIds = Array.isArray(md.children) ? md.children.map(String).filter(Boolean) : [];
      const stubCount = typeof md.count === "number" ? md.count : childIds.length;
      const isContinueThread = stubCount === 0 && childIds.length === 0;
      moreStubs.push({
        id: String(md.id ?? "_"),
        parentId: String(md.parent_id ?? ""),
        count: stubCount,
        depth: typeof md.depth === "number" ? md.depth : 0,
        childrenIds: childIds,
        ...(isContinueThread ? { isContinueThread: true } : {}),
      });
    }
  }

  return { comments, moreStubs };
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
 * Merges expanded comment subtrees or flat `/api/morechildren` comments into their matching
 * `parentId` positions inside `baseTree` with accurate depth rebasing.
 */
export function mergeExpandedComments(baseTree: RedditComment[], expanded: RedditComment[]): RedditComment[] {
  if (expanded.length === 0) return baseTree;

  const byFullname = new Map<string, RedditComment>();
  const roots = cloneCommentTree(baseTree, byFullname);

  let pending = [...expanded];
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

  for (const orphan of pending) {
    if (byFullname.has(orphan.fullname)) continue;
    const cloned = cloneCommentTree([orphan], new Map())[0];
    roots.push(cloned);
    registerCommentSubtree(cloned, byFullname);
  }

  return roots;
}

/** Parses a Reddit `t5` subreddit listing item (preserving explicit `subredditType`). */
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

/** Parses an official OAuth inbox message or comment reply (`t1` / `t4`). */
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

// ── Official Public Atom RSS Feed Parsers (anonymous fallback; zero HTML scraping) ──

interface AtomLink {
  "@_href"?: string;
  "@_rel"?: string;
}

interface AtomEntry {
  id?: string;
  title?: string | number | boolean | { "#text"?: string };
  link?: AtomLink | AtomLink[];
  author?: { name?: string; uri?: string };
  updated?: string;
  published?: string;
  content?: string | number | boolean | { "#text"?: string };
  category?: { "@_term"?: string; "@_label"?: string };
  "media:thumbnail"?: { "@_url"?: string };
}

function atomText(value: AtomEntry["title"]): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return value["#text"] ?? "";
}

function atomHref(entry: AtomEntry): string {
  const links = Array.isArray(entry.link) ? entry.link : entry.link ? [entry.link] : [];
  const alt = links.find((l) => l["@_rel"] === "alternate") ?? links[0];
  return alt?.["@_href"] ?? "";
}

function atomAuthorName(entry: AtomEntry): string {
  const raw = typeof entry.author?.name === "string" ? entry.author.name.trim() : "";
  if (!raw) return "[deleted]";
  return raw.replace(/^\/?u\//i, "");
}

function atomHtmlToPlainText(rawContent: string): string {
  const html = decodeHtmlEntities(rawContent);
  const scOnIndex = html.indexOf("<!-- SC_ON -->");
  const body = scOnIndex >= 0 ? html.slice(0, scOnIndex) : html;
  return body
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\[(link|comments)\]/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractAtomExternalLink(rawContent: string, permalink: string): string | undefined {
  const html = decodeHtmlEntities(rawContent);
  const match = html.match(/<a[^>]+href="([^"]+)"[^>]*>\[link\]<\/a>/i);
  const href = match?.[1]?.trim();
  if (!href || !isSafeHttpUrl(href)) return undefined;
  if (urlsReferToSameRedditPath(href, permalink)) return undefined;
  return href;
}

function extractAtomImageUrl(rawContent: string): string | undefined {
  const html = decodeHtmlEntities(rawContent);
  const match = html.match(/<img[^>]+src="([^"]+)"/i);
  const url = match?.[1]?.trim();
  if (!url) return undefined;
  const normalized = normalizeImageUrl(url);
  if (normalized && IMAGE_EXT_RE.test(normalized)) return normalized;
  return undefined;
}

function parseAtomXmlEntries(xml: string): { entries: AtomEntry[]; feedTitle?: string } {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", parseTagValue: false });
  let doc: { feed?: { title?: AtomEntry["title"]; entry?: AtomEntry | AtomEntry[] } };
  try {
    doc = parser.parse(xml) as { feed?: { title?: AtomEntry["title"]; entry?: AtomEntry | AtomEntry[] } };
  } catch (err) {
    throw new Error(`Could not parse Reddit Atom feed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!doc.feed) {
    throw new Error("Reddit response was not a valid Atom feed.");
  }
  const entries = doc.feed.entry ? (Array.isArray(doc.feed.entry) ? doc.feed.entry : [doc.feed.entry]) : [];
  const feedTitle = decodeHtmlEntities(atomText(doc.feed.title)).trim() || undefined;
  return { entries, feedTitle };
}

function atomEntryToPost(entry: AtomEntry, fallbackSubreddit = "unknown"): RedditPost | null {
  const rawId = typeof entry.id === "string" ? entry.id.trim() : "";
  const url = absolutizeRedditUrl(atomHref(entry));
  let id = "";
  let fullname = "";

  if (rawId.startsWith("t3_")) {
    fullname = rawId.toLowerCase();
    id = fullname.slice(3);
  } else if (url) {
    try {
      const ref = parsePostRef(url);
      id = ref.id;
      fullname = ref.fullname;
    } catch {
      return null;
    }
  }
  if (!id || !fullname) return null;

  const rawContent = atomText(entry.content);
  const permalink = url || `https://www.reddit.com/comments/${id}/`;
  const subreddit = entry.category?.["@_term"]?.trim() || permalink.match(/\/r\/([^/]+)\//i)?.[1] || fallbackSubreddit;
  const externalUrl = extractAtomExternalLink(rawContent, permalink);
  const imageUrl = extractAtomImageUrl(rawContent);
  const thumb = normalizeImageUrl(entry["media:thumbnail"]?.["@_url"]);
  const selftext = atomHtmlToPlainText(rawContent);
  let domain: string | undefined;
  if (externalUrl) {
    try {
      domain = new URL(externalUrl).hostname.replace(/^www\./i, "");
    } catch {
      // ignore malformed external URL
    }
  }

  return {
    id,
    fullname,
    subreddit,
    title: decodeHtmlEntities(atomText(entry.title)).trim() || "(Untitled post)",
    author: atomAuthorName(entry),
    createdAt: entry.published ?? entry.updated,
    permalink,
    ...(externalUrl ? { url: externalUrl } : {}),
    ...(domain ? { domain } : {}),
    ...(selftext ? { selftext } : {}),
    ...(thumb ? { thumbnail: thumb } : {}),
    ...(imageUrl ? { images: [imageUrl] } : {}),
    source: "rss",
  };
}

/** Parses official public Reddit Atom feed XML (`/r/{sub}/{sort}.rss`) into `RedditPost[]`. */
export function parseAtomFeedPosts(xml: string, fallbackSubreddit = "unknown"): RedditPost[] {
  const { entries } = parseAtomXmlEntries(xml);
  const posts: RedditPost[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    const rawId = typeof entry.id === "string" ? entry.id.trim() : "";
    if (rawId && !rawId.startsWith("t3_")) continue;
    const post = atomEntryToPost(entry, fallbackSubreddit);
    if (!post || seen.has(post.fullname)) continue;
    seen.add(post.fullname);
    posts.push(post);
  }
  return posts;
}

/** Parses official public Reddit post thread Atom feed XML (`/comments/{id}.rss`) into post + comments. */
export function parseAtomPostThread(xml: string, fallbackPostId: string, sort: CommentSort): RedditPostThread {
  const { entries, feedTitle } = parseAtomXmlEntries(xml);
  let post: RedditPost | null = null;
  const comments: RedditComment[] = [];

  for (const entry of entries) {
    const rawId = typeof entry.id === "string" ? entry.id.trim() : "";
    if (rawId.startsWith("t3_") || (!post && !rawId.startsWith("t1_"))) {
      const parsed = atomEntryToPost(entry);
      if (parsed) {
        post = parsed;
        continue;
      }
    }

    if (rawId.startsWith("t1_")) {
      const fullname = rawId.toLowerCase();
      const id = fullname.slice(3);
      const rawContent = atomText(entry.content);
      const body = atomHtmlToPlainText(rawContent);
      const permalink = absolutizeRedditUrl(atomHref(entry)) || undefined;
      const subreddit = entry.category?.["@_term"]?.trim() || post?.subreddit;

      comments.push({
        id,
        fullname,
        parentId: post?.fullname ?? `t3_${fallbackPostId}`,
        author: atomAuthorName(entry),
        createdAt: entry.published ?? entry.updated,
        body,
        depth: 0,
        ...(subreddit ? { subreddit } : {}),
        ...(permalink ? { permalink } : {}),
        replies: [],
      });
    }
  }

  if (!post) {
    post = {
      id: fallbackPostId,
      fullname: `t3_${fallbackPostId}`,
      subreddit: comments[0]?.subreddit || "reddit",
      title: feedTitle || `Post ${fallbackPostId}`,
      author: "[unknown]",
      permalink: `https://www.reddit.com/comments/${fallbackPostId}/`,
      numComments: comments.length,
      source: "rss",
    };
  } else if (post.numComments === undefined) {
    post.numComments = comments.length;
  }

  return {
    post,
    comments,
    moreStubs: [],
    commentCount: comments.length,
    sort,
    source: "rss",
  };
}

/** Parses official public Reddit user activity Atom feed XML (`/user/{u}/{tab}.rss`). */
export function parseAtomUserActivity(xml: string): RedditActivityItem[] {
  const { entries } = parseAtomXmlEntries(xml);
  const items: RedditActivityItem[] = [];

  for (const entry of entries) {
    const rawId = typeof entry.id === "string" ? entry.id.trim() : "";
    if (rawId.startsWith("t3_")) {
      const post = atomEntryToPost(entry);
      if (post) items.push({ kind: "post", post });
    } else if (rawId.startsWith("t1_")) {
      const fullname = rawId.toLowerCase();
      const id = fullname.slice(3);
      const permalink = absolutizeRedditUrl(atomHref(entry)) || undefined;
      const linkTitle = decodeHtmlEntities(atomText(entry.title)).trim() || undefined;
      items.push({
        kind: "comment",
        comment: {
          id,
          fullname,
          author: atomAuthorName(entry),
          createdAt: entry.published ?? entry.updated,
          body: atomHtmlToPlainText(atomText(entry.content)),
          depth: 0,
          ...(entry.category?.["@_term"] ? { subreddit: entry.category["@_term"].trim() } : {}),
          ...(linkTitle ? { linkTitle } : {}),
          ...(permalink ? { permalink } : {}),
          replies: [],
        },
      });
    }
  }

  return items;
}
