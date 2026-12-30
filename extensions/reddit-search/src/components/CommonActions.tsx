import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  LaunchType,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  buildKeyValueTable,
  buildMarkdownTable,
  escapeMarkdownText,
  formatRelativeTime,
  formatScore,
  modShortcut,
  sanitizeUserMarkdown,
} from "../oauth/format";
import type { RedditComment, RedditPost } from "../oauth/types";
import { isSafeHttpUrl } from "../oauth/urls";

/** Safely launches the Reddit Account command with failure toast feedback. */
export async function openRedditAccountCommand(): Promise<void> {
  try {
    await launchCommand({ name: "account", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Reddit Account" });
  }
}

/** Builds clean, Windows-safe Markdown for a post preview in a split List.Item.Detail pane. */
export function buildPostPreviewMarkdown(post: RedditPost): string {
  const parts: string[] = [];

  parts.push(`## ${escapeMarkdownText(post.title)}`);

  const badgeLabels: string[] = [];
  if (post.nsfw) badgeLabels.push("NSFW");
  if (post.spoiler) badgeLabels.push("Spoiler");
  if (post.stickied) badgeLabels.push("Pinned");
  if (post.locked) badgeLabels.push("Locked");
  if (post.archived) badgeLabels.push("Archived");
  if (post.flair) badgeLabels.push(post.flair);
  if (post.voted === "up") badgeLabels.push("Upvoted");
  if (post.voted === "down") badgeLabels.push("Downvoted");
  if (post.saved) badgeLabels.push("Saved");

  const metaRows: Array<[string, string]> = [
    ["Subreddit", `r/${escapeMarkdownText(post.subreddit)}`],
    ["Author", `u/${escapeMarkdownText(post.author)}`],
  ];
  if (post.score !== undefined) {
    const ratio = post.upvoteRatio !== undefined ? ` (${Math.round(post.upvoteRatio * 100)}% upvoted)` : "";
    metaRows.push(["Score", `${formatScore(post.score)}${ratio}`]);
  }
  if (post.numComments !== undefined) {
    metaRows.push(["Comments", formatScore(post.numComments)]);
  }
  if (post.createdAt) {
    const rel = formatRelativeTime(post.createdAt);
    if (rel) metaRows.push(["Posted", rel]);
  }
  if (post.domain) {
    metaRows.push(["Domain", escapeMarkdownText(post.domain)]);
  }
  if (badgeLabels.length > 0) {
    metaRows.push(["Tags", escapeMarkdownText(badgeLabels.join(" \u00b7 "))]);
  }
  if (post.source === "rss") {
    metaRows.push(["Source", "Public Atom Feed (Sign in via Reddit Account for scores, voting, and full threads)"]);
  }

  parts.push(buildKeyValueTable(metaRows, "Details", "Info"));

  if (post.images && post.images.length > 0 && isSafeHttpUrl(post.images[0])) {
    parts.push(`![Post Image](${post.images[0]})`);
    if (post.images.length > 1) {
      parts.push(`*Gallery with ${post.images.length} images. Open full post to view all.*`);
    }
  } else if (post.thumbnail && isSafeHttpUrl(post.thumbnail)) {
    parts.push(`![Thumbnail](${post.thumbnail})`);
  }

  if (post.isVideo && post.videoUrl) {
    const dur = post.videoDuration ? ` (${post.videoDuration}s)` : "";
    parts.push(`> **Video post${dur}** \u2014 Open in browser to play.`);
  }

  if (post.crosspostParent) {
    const cp = post.crosspostParent;
    parts.push(
      `> **Crosspost from r/${escapeMarkdownText(cp.subreddit)}** by u/${escapeMarkdownText(cp.author)}: ${escapeMarkdownText(cp.title)}`,
    );
  }

  if (post.poll && post.poll.options.length > 0) {
    const pollRows = post.poll.options.map((opt, idx) => [
      `${idx + 1}. ${escapeMarkdownText(opt.text)}`,
      opt.voteCount !== undefined ? formatScore(opt.voteCount) : "\u2014",
    ]);
    parts.push("### Poll");
    parts.push(buildMarkdownTable(["Option", "Votes"], pollRows));
  }

  if (post.selftext) {
    const trimmed = post.selftext.length > 3_000 ? `${post.selftext.slice(0, 3_000)}\n\n\u2026` : post.selftext;
    parts.push(sanitizeUserMarkdown(trimmed));
  } else if (post.url && isSafeHttpUrl(post.url)) {
    parts.push(`**External Link:** [${escapeMarkdownText(post.url)}](${post.url})`);
  }

  return parts.join("\n\n");
}

/** Builds complete Markdown for the pushed full-screen Post Detail view. */
export function buildPostFullMarkdown(post: RedditPost): string {
  const parts: string[] = [];
  parts.push(`# ${escapeMarkdownText(post.title)}`);

  if (post.crosspostParent) {
    const cp = post.crosspostParent;
    parts.push(
      `> **Crosspost from r/${escapeMarkdownText(cp.subreddit)}** by u/${escapeMarkdownText(cp.author)}: [${escapeMarkdownText(cp.title)}](${cp.permalink})`,
    );
  }

  if (post.images && post.images.length > 0) {
    for (const img of post.images.slice(0, 6)) {
      if (isSafeHttpUrl(img)) {
        parts.push(`![Post Image](${img})`);
      }
    }
    if (post.images.length > 6) {
      parts.push(`*Showing 6 of ${post.images.length} gallery images.*`);
    }
  } else if (post.thumbnail && isSafeHttpUrl(post.thumbnail)) {
    parts.push(`![Thumbnail](${post.thumbnail})`);
  }

  if (post.poll && post.poll.options.length > 0) {
    const pollRows = post.poll.options.map((opt, idx) => [
      `${idx + 1}. ${escapeMarkdownText(opt.text)}`,
      opt.voteCount !== undefined ? formatScore(opt.voteCount) : "\u2014",
    ]);
    parts.push("## Poll");
    parts.push(buildMarkdownTable(["Option", "Votes"], pollRows));
  }

  if (post.selftext) {
    parts.push(sanitizeUserMarkdown(post.selftext));
  } else if (post.url && isSafeHttpUrl(post.url)) {
    parts.push(`**Link:** [${escapeMarkdownText(post.url)}](${post.url})`);
  } else {
    parts.push("*No body text.*");
  }

  return parts.join("\n\n");
}

/** Builds clean Markdown for a single comment detail view. */
export function buildCommentMarkdown(comment: RedditComment, postTitle?: string): string {
  const parts: string[] = [];
  const tags: string[] = [];
  if (comment.isSubmitter) tags.push("OP");
  if (comment.distinguished === "moderator") tags.push("MOD");
  if (comment.distinguished === "admin") tags.push("ADMIN");
  if (comment.stickied) tags.push("Pinned");
  if (comment.authorFlair) tags.push(comment.authorFlair);
  if (comment.voted === "up") tags.push("Upvoted");
  if (comment.voted === "down") tags.push("Downvoted");
  if (comment.saved) tags.push("Saved");

  const heading = `### u/${escapeMarkdownText(comment.author)}${tags.length ? ` (${escapeMarkdownText(tags.join(" \u00b7 "))})` : ""}`;
  parts.push(heading);

  const metaRows: Array<[string, string]> = [];
  if (postTitle || comment.linkTitle) {
    metaRows.push(["Thread", escapeMarkdownText(postTitle ?? comment.linkTitle ?? "")]);
  }
  if (comment.subreddit) {
    metaRows.push(["Subreddit", `r/${escapeMarkdownText(comment.subreddit)}`]);
  }
  if (comment.score !== undefined) {
    metaRows.push(["Score", formatScore(comment.score)]);
  }
  if (comment.createdAt) {
    const rel = formatRelativeTime(comment.createdAt);
    if (rel) metaRows.push(["Posted", rel]);
  }
  if (comment.editedAt) {
    const rel = formatRelativeTime(comment.editedAt);
    if (rel) metaRows.push(["Edited", rel]);
  }
  if (comment.depth > 0) {
    metaRows.push(["Reply Depth", `Level ${comment.depth + 1}`]);
  }
  if (metaRows.length > 0) {
    parts.push(buildKeyValueTable(metaRows, "Comment", "Info"));
  }

  parts.push(comment.body ? sanitizeUserMarkdown(comment.body) : "*[empty comment]*");
  return parts.join("\n\n");
}

/** Full-screen pushed detail view for reading a complete post without split-pane truncation. */
export function PostFullDetailView({ post }: { post: RedditPost }) {
  const safeExternalUrl = post.url && isSafeHttpUrl(post.url) ? post.url : undefined;

  return (
    <Detail
      navigationTitle={post.title}
      markdown={buildPostFullMarkdown(post)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Subreddit" text={`r/${post.subreddit}`} />
          <Detail.Metadata.Label title="Author" text={`u/${post.author}`} />
          {post.score !== undefined && (
            <Detail.Metadata.Label
              title="Score"
              text={`${formatScore(post.score)}${post.upvoteRatio !== undefined ? ` (${Math.round(post.upvoteRatio * 100)}%)` : ""}`}
            />
          )}
          {post.numComments !== undefined && (
            <Detail.Metadata.Label title="Comments" text={formatScore(post.numComments)} />
          )}
          {post.createdAt && <Detail.Metadata.Label title="Posted" text={formatRelativeTime(post.createdAt)} />}
          {post.flair && <Detail.Metadata.Label title="Flair" text={post.flair} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="Reddit Post" target={post.permalink} text="Open on Reddit" />
          {safeExternalUrl && (
            <Detail.Metadata.Link title="External Link" target={safeExternalUrl} text={post.domain || "Open Link"} />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open Post on Reddit" url={post.permalink} icon={Icon.Globe} />
            {safeExternalUrl && (
              <Action.OpenInBrowser
                title="Open Link in Browser"
                url={safeExternalUrl}
                icon={Icon.Link}
                shortcut={modShortcut(["shift"], "o")}
              />
            )}
            <Action.CopyToClipboard
              title="Copy Post Link"
              content={post.permalink}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            {post.selftext && (
              <Action.CopyToClipboard
                title="Copy Post Text"
                content={post.selftext}
                shortcut={Keyboard.Shortcut.Common.CopyName}
              />
            )}
          </ActionPanel.Section>
          <AccountUtilitySection />
        </ActionPanel>
      }
    />
  );
}

/** Full-screen pushed detail view for reading long comments. */
export function CommentFullDetailView({ comment, postTitle }: { comment: RedditComment; postTitle?: string }) {
  const safePermalink = comment.permalink && isSafeHttpUrl(comment.permalink) ? comment.permalink : undefined;

  return (
    <Detail
      navigationTitle={`Comment by u/${comment.author}`}
      markdown={buildCommentMarkdown(comment, postTitle)}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {safePermalink && (
              <Action.OpenInBrowser title="Open Comment on Reddit" url={safePermalink} icon={Icon.Globe} />
            )}
            <Action.CopyToClipboard
              title="Copy Comment Text"
              content={comment.body}
              shortcut={safePermalink ? Keyboard.Shortcut.Common.Copy : undefined}
            />
            {safePermalink && (
              <Action.CopyToClipboard
                title="Copy Comment Link"
                content={safePermalink}
                shortcut={Keyboard.Shortcut.Common.CopyName}
              />
            )}
          </ActionPanel.Section>
          <AccountUtilitySection />
        </ActionPanel>
      }
    />
  );
}

/** Standard non-destructive utility section shared across all Reddit OAuth views. */
export function AccountUtilitySection({
  onRefresh,
  isPrimarySection = false,
}: {
  onRefresh?: () => void;
  isPrimarySection?: boolean;
}) {
  return (
    <ActionPanel.Section title="Account & Tools">
      {onRefresh && (
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={isPrimarySection ? undefined : Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      )}
      <Action
        title="Manage Reddit Account"
        icon={Icon.PersonCircle}
        shortcut={isPrimarySection && !onRefresh ? undefined : modShortcut(["shift"], "a")}
        onAction={() => {
          void openRedditAccountCommand();
        }}
      />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );
}
