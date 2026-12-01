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
  escapeMarkdownText,
  formatRelativeTime,
  formatScore,
  formatShortDate,
  sanitizeUserMarkdown,
  truncateLine,
} from "../lib/format";
import type { RedditComment, RedditPost } from "../lib/types";

/** Opens the Account & Session command safely via launchCommand. */
export async function openAccountSessionCommand(): Promise<void> {
  try {
    await launchCommand({ name: "session-status", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Failed to open Account & Session" });
  }
}

/** Builds focused Markdown for the split-pane preview of a Reddit post without duplicating Metadata rows. */
export function buildPostPreviewMarkdown(post: RedditPost): string {
  const sections: string[] = [];
  sections.push(`## ${escapeMarkdownText(post.title)}`);

  const firstImage = post.images?.[0];
  if (firstImage && !post.nsfw && !post.spoiler) {
    sections.push(`![Post Image](${firstImage})`);
  } else if (post.nsfw || post.spoiler) {
    const label = post.nsfw ? "NSFW / 18+ media hidden in preview" : "Spoiler media hidden in preview";
    sections.push(`> *${label}. Open full post or browser to view.*`);
  }

  if (post.selftext) {
    const body = sanitizeUserMarkdown(post.selftext);
    sections.push(body.length > 2500 ? `${body.slice(0, 2500).trimEnd()}\u2026` : body);
  } else if (post.snippet) {
    sections.push(sanitizeUserMarkdown(post.snippet));
  } else if (post.url) {
    sections.push(`[${escapeMarkdownText(post.domain || post.url)}](${post.url})`);
  }

  if (post.poll && post.poll.options.length > 0) {
    const rows = post.poll.options.map((opt, idx) => [
      `${idx + 1}. ${escapeMarkdownText(opt.text)}`,
      opt.voteCount !== undefined ? formatScore(opt.voteCount) : "Hidden",
    ]);
    sections.push("### Poll Options\n\n" + buildKeyValueTable(rows as Array<[string, string]>, "Option", "Votes"));
  }

  if (post.crosspostParent) {
    sections.push(
      `> **Crossposted from r/${escapeMarkdownText(post.crosspostParent.subreddit)}** by u/${escapeMarkdownText(post.crosspostParent.author)}: ${escapeMarkdownText(post.crosspostParent.title)}`,
    );
  }

  return sections.join("\n\n");
}

/** Builds full-width Markdown for reading a complete post in a dedicated Detail view. */
export function buildPostFullMarkdown(post: RedditPost): string {
  const sections: string[] = [];
  sections.push(`# ${escapeMarkdownText(post.title)}`);

  const images = post.images ?? [];
  for (const img of images.slice(0, 4)) {
    sections.push(`![Post Image](${img})`);
  }

  if (post.selftext) {
    sections.push(sanitizeUserMarkdown(post.selftext));
  } else if (post.url) {
    sections.push(`**External Link:** [${escapeMarkdownText(post.url)}](${post.url})`);
  }

  if (post.videoUrl) {
    const dur = post.videoDuration ? ` (${post.videoDuration}s)` : "";
    sections.push(`**Reddit Video${dur}:** [Open Video Stream](${post.videoUrl})`);
  }

  if (post.poll && post.poll.options.length > 0) {
    const rows: Array<[string, string]> = post.poll.options.map((opt, idx) => [
      `${idx + 1}. ${opt.text}`,
      opt.voteCount !== undefined ? `${opt.voteCount.toLocaleString("en-US")} votes` : "Votes hidden",
    ]);
    sections.push("### Poll\n\n" + buildKeyValueTable(rows, "Option", "Votes"));
  }

  if (post.crosspostParent) {
    sections.push(
      `### Crosspost Origin\n\n` +
        buildKeyValueTable(
          [
            ["Subreddit", `r/${escapeMarkdownText(post.crosspostParent.subreddit)}`],
            ["Author", `u/${escapeMarkdownText(post.crosspostParent.author)}`],
            ["Title", escapeMarkdownText(post.crosspostParent.title)],
            ["Score", formatScore(post.crosspostParent.score)],
          ],
          "Property",
          "Details",
        ),
    );
  }

  return sections.join("\n\n");
}

/** Builds clean Markdown for a single comment in the split preview or full detail view. */
export function buildCommentMarkdown(comment: RedditComment): string {
  const badges: string[] = [];
  if (comment.isSubmitter) badges.push("OP");
  if (comment.distinguished === "moderator") badges.push("MOD");
  if (comment.distinguished === "admin") badges.push("ADMIN");
  if (comment.stickied) badges.push("PINNED");

  const badgeSuffix = badges.length > 0 ? ` [${badges.join(" / ")}]` : "";
  const age = formatRelativeTime(comment.createdAt);
  const header = `**u/${escapeMarkdownText(comment.author)}**${badgeSuffix} · ${formatScore(comment.score)} pts${age ? ` · ${age}` : ""}`;
  const body = sanitizeUserMarkdown(comment.body || "*[empty comment]*");
  return `${header}\n\n${body}`;
}

/** Dedicated full-width reader view for a single Reddit post (pushed via Action.Push). */
export function PostFullDetailView({ post }: { post: RedditPost }) {
  return (
    <Detail
      navigationTitle={truncateLine(post.title, 48)}
      markdown={buildPostFullMarkdown(post)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Subreddit" text={`r/${post.subreddit}`} />
          <Detail.Metadata.Label title="Author" text={`u/${post.author}`} />
          <Detail.Metadata.Label title="Score" text={`${post.score.toLocaleString("en-US")} points`} />
          <Detail.Metadata.Label title="Comments" text={post.numComments.toLocaleString("en-US")} />
          {post.createdAt ? <Detail.Metadata.Label title="Posted" text={formatShortDate(post.createdAt)} /> : null}
          {post.flair ? <Detail.Metadata.Label title="Flair" text={post.flair} /> : null}
          {post.url ? <Detail.Metadata.Link title="Link" target={post.url} text={post.domain || post.url} /> : null}
          <Detail.Metadata.Link title="Permalink" target={post.permalink} text="Open on Reddit" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Browser" url={post.permalink} />
          {post.url ? <Action.OpenInBrowser title="Open Link URL" url={post.url} /> : null}
          <Action.CopyToClipboard title="Copy Post Link" content={post.permalink} />
          <Action.CopyToClipboard title="Copy Post Title" content={post.title} />
        </ActionPanel>
      }
    />
  );
}

/** Dedicated full-width reader view for a single Reddit comment (pushed via Action.Push). */
export function CommentFullDetailView({ comment, postPermalink }: { comment: RedditComment; postPermalink: string }) {
  const url = comment.permalink || postPermalink;
  return (
    <Detail
      navigationTitle={`Comment by u/${comment.author}`}
      markdown={buildCommentMarkdown(comment)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Author" text={`u/${comment.author}`} />
          <Detail.Metadata.Label title="Score" text={`${comment.score.toLocaleString("en-US")} points`} />
          {comment.createdAt ? (
            <Detail.Metadata.Label title="Posted" text={formatShortDate(comment.createdAt)} />
          ) : null}
          {comment.authorFlair ? <Detail.Metadata.Label title="Flair" text={comment.authorFlair} /> : null}
          <Detail.Metadata.Link title="Permalink" target={url} text="Open on Reddit" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Comment in Browser" url={url} />
          <Action.CopyToClipboard title="Copy Comment Text" content={comment.body} />
          <Action.CopyToClipboard title="Copy Comment Link" content={url} />
        </ActionPanel>
      }
    />
  );
}

/** Standard session & preferences actions (never binds reserved Cmd+, / Ctrl+, shortcut). */
export function SessionUtilitySection({ onRefresh }: { onRefresh?: () => void }) {
  return (
    <ActionPanel.Section title="Session & Settings">
      {onRefresh ? (
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      ) : null}
      <Action title="Manage Account & Session" icon={Icon.PersonCircle} onAction={openAccountSessionCommand} />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );
}
