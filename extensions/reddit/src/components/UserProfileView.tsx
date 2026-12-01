import { useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getRedditClient } from "../lib/client";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatRelativeTime,
  formatScore,
  formatShortDate,
  getErrorMessage,
  modShortcut,
  sanitizeUserMarkdown,
  truncateLine,
} from "../lib/format";
import type { RedditActivityItem, UserActivityTab } from "../lib/types";
import { PostThreadView } from "./PostThreadView";
import { SessionUtilitySection, buildCommentMarkdown, buildPostPreviewMarkdown } from "./CommonActions";

type PublicUserTab = Extract<UserActivityTab, "overview" | "submitted" | "comments">;

/** Pushed List view displaying a Reddit user's profile and paginated public activity. */
export function UserProfileView({ username }: { username: string }) {
  const [tab, setTab] = useState<PublicUserTab>("overview");
  const [showDetail, setShowDetail] = useState(true);
  const profileAbortable = useRef<AbortController | undefined>(undefined);
  const activityAbortable = useRef<AbortController | undefined>(undefined);

  const {
    data: user,
    isLoading: isProfileLoading,
    error: profileError,
    revalidate: revalidateProfile,
  } = usePromise(
    async (userArg: string) => getRedditClient().getUserProfile(userArg, profileAbortable.current?.signal),
    [username],
    {
      abortable: profileAbortable,
      failureToastOptions: { title: `Failed to load u/${username}` },
    },
  );

  const activityKey = `${username}:${tab}`;
  const activeActivityKeyRef = useRef(activityKey);
  const [activityErrorState, setActivityErrorState] = useState<{ key: string; error: Error } | null>(null);

  const {
    data: activityItems,
    isLoading: isActivityLoading,
    error: baseActivityError,
    pagination,
    revalidate: revalidateActivity,
  } = usePromise(
    (userArg: string, activeTab: PublicUserTab) => async (options: { cursor?: string }) => {
      activeActivityKeyRef.current = `${userArg}:${activeTab}`;
      const page = await getRedditClient().getUserActivity({
        username: userArg,
        tab: activeTab,
        limit: 25,
        after: options.cursor,
        signal: activityAbortable.current?.signal,
      });
      return {
        data: page.items,
        hasMore: page.hasMore,
        cursor: page.after,
      };
    },
    [username, tab],
    {
      abortable: activityAbortable,
      failureToastOptions: { title: `Failed to load activity for u/${username}` },
      onData: () => {
        setActivityErrorState(null);
      },
    },
  );

  useEffect(() => {
    if (baseActivityError) {
      setActivityErrorState({ key: activeActivityKeyRef.current, error: baseActivityError });
    }
  }, [baseActivityError]);

  const activityError = activityErrorState?.key === activityKey ? activityErrorState.error : undefined;
  const items: RedditActivityItem[] = activityItems ?? [];
  const isLoading = isProfileLoading || isActivityLoading;
  const combinedError = profileError ?? activityError;
  const hasAnyContent = Boolean(user) || items.length > 0;

  function handleRefresh() {
    void revalidateProfile();
    void revalidateActivity();
  }

  function renderProfileMarkdown(): string {
    if (!user) return "";
    const blocks: string[] = [];
    blocks.push(`## u/${escapeMarkdownText(user.username)}`);
    if (user.displayName) {
      blocks.push(`**${escapeMarkdownText(user.displayName)}**`);
    }
    if (user.bio) {
      blocks.push(sanitizeUserMarkdown(user.bio));
    }
    const rows: Array<[string, string]> = [
      ["Total Karma", user.totalKarma !== undefined ? user.totalKarma.toLocaleString("en-US") : "Unknown"],
      ["Post Karma", user.postKarma !== undefined ? user.postKarma.toLocaleString("en-US") : "Unknown"],
      ["Comment Karma", user.commentKarma !== undefined ? user.commentKarma.toLocaleString("en-US") : "Unknown"],
      ["Account Created", formatShortDate(user.createdAt)],
    ];
    const badges: string[] = [];
    if (user.isMod) badges.push("Moderator");
    if (user.isEmployee) badges.push("Reddit Admin");
    if (user.verified) badges.push("Verified");
    if (user.suspended) badges.push("Suspended");
    if (badges.length > 0) rows.push(["Status", badges.join(" · ")]);
    blocks.push(buildKeyValueTable(rows, "Metric", "Value"));
    return blocks.join("\n\n");
  }

  return (
    <List
      navigationTitle={`u/${username}`}
      isLoading={isLoading}
      isShowingDetail={showDetail && hasAnyContent}
      pagination={pagination}
      searchBarPlaceholder={`Filter u/${username} activity...`}
      searchBarAccessory={
        <List.Dropdown tooltip="Activity Tab" value={tab} onChange={(val) => setTab(val as PublicUserTab)}>
          <List.Dropdown.Item title="Overview" value="overview" icon={Icon.List} />
          <List.Dropdown.Item title="Posts" value="submitted" icon={Icon.Document} />
          <List.Dropdown.Item title="Comments" value="comments" icon={Icon.SpeechBubble} />
        </List.Dropdown>
      }
    >
      {combinedError && !hasAnyContent ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={`Could Not Load u/${username}`}
          description={getErrorMessage(combinedError)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
              <Action.OpenInBrowser title="Open Profile in Browser" url={`https://www.reddit.com/user/${username}`} />
              <SessionUtilitySection />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {user ? (
            <List.Section title="Profile">
              <List.Item
                key={`profile-${user.username}`}
                icon={user.avatar ? { source: user.avatar } : Icon.PersonCircle}
                title={`u/${user.username}`}
                subtitle={user.totalKarma !== undefined ? `${formatScore(user.totalKarma)} karma` : undefined}
                accessories={
                  showDetail
                    ? undefined
                    : [
                        ...(user.createdAt ? [{ text: `Joined ${formatShortDate(user.createdAt)}` }] : []),
                        ...(user.suspended ? [{ tag: { value: "Suspended", color: Color.Red } }] : []),
                      ]
                }
                detail={<List.Item.Detail markdown={renderProfileMarkdown()} />}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser title="Open Profile in Browser" url={user.url} />
                    <Action.CopyToClipboard
                      title="Copy Profile Link"
                      content={user.url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action
                      title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                      icon={Icon.Sidebar}
                      shortcut={modShortcut(["shift"], "p")}
                      onAction={() => setShowDetail((prev) => !prev)}
                    />
                    <SessionUtilitySection onRefresh={handleRefresh} />
                  </ActionPanel>
                }
              />
            </List.Section>
          ) : null}

          <List.Section
            title={tab === "submitted" ? "Posts" : tab === "comments" ? "Comments" : "Recent Activity"}
            subtitle={activityError && items.length === 0 ? "Failed to load" : `${items.length} loaded`}
          >
            {activityError && items.length === 0 ? (
              <List.Item
                key="activity-load-error"
                icon={{ source: Icon.Warning, tintColor: Color.Red }}
                title="Could Not Load Activity"
                subtitle={getErrorMessage(activityError)}
                detail={
                  <List.Item.Detail markdown={`## Could Not Load Activity\n\n${getErrorMessage(activityError)}`} />
                }
                actions={
                  <ActionPanel>
                    <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
                    <Action.OpenInBrowser
                      title="Open Profile in Browser"
                      url={`https://www.reddit.com/user/${username}`}
                    />
                    <SessionUtilitySection onRefresh={handleRefresh} />
                  </ActionPanel>
                }
              />
            ) : null}
            {items.map((item, idx) => {
              if (item.kind === "post" && item.post) {
                const post = item.post;
                return (
                  <List.Item
                    key={`post-${post.fullname}-${idx}`}
                    icon={Icon.Document}
                    title={post.title}
                    subtitle={`r/${post.subreddit}`}
                    accessories={
                      showDetail
                        ? [{ text: formatScore(post.score) }]
                        : [
                            { text: `${formatScore(post.score)} pts` },
                            { text: `${post.numComments} comments` },
                            { text: formatRelativeTime(post.createdAt) },
                          ]
                    }
                    detail={
                      <List.Item.Detail
                        markdown={buildPostPreviewMarkdown(post)}
                        metadata={
                          <List.Item.Detail.Metadata>
                            <List.Item.Detail.Metadata.Label title="Subreddit" text={`r/${post.subreddit}`} />
                            <List.Item.Detail.Metadata.Label title="Score" text={`${formatScore(post.score)} pts`} />
                            <List.Item.Detail.Metadata.Label title="Comments" text={String(post.numComments)} />
                            {post.createdAt ? (
                              <List.Item.Detail.Metadata.Label
                                title="Posted"
                                text={formatRelativeTime(post.createdAt)}
                              />
                            ) : null}
                          </List.Item.Detail.Metadata>
                        }
                      />
                    }
                    actions={
                      <ActionPanel>
                        <Action.Push
                          title="Read Post & Comments"
                          icon={Icon.Book}
                          target={<PostThreadView postRef={post.fullname} initialPost={post} />}
                        />
                        <Action.OpenInBrowser title="Open in Browser" url={post.permalink} />
                        <Action.CopyToClipboard
                          title="Copy Post Link"
                          content={post.permalink}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action
                          title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "p")}
                          onAction={() => setShowDetail((prev) => !prev)}
                        />
                        <SessionUtilitySection onRefresh={handleRefresh} />
                      </ActionPanel>
                    }
                  />
                );
              }

              if (item.kind === "comment" && item.comment) {
                const comment = item.comment;
                const postRef = comment.permalink || comment.linkId || "";
                const openUrl = comment.permalink || `https://www.reddit.com/user/${username}/comments`;
                return (
                  <List.Item
                    key={`comment-${comment.fullname}-${idx}`}
                    icon={Icon.SpeechBubble}
                    title={truncateLine(comment.body || "(Empty comment)", 90)}
                    subtitle={comment.subreddit ? `r/${comment.subreddit}` : undefined}
                    accessories={
                      showDetail
                        ? [{ text: formatScore(comment.score) }]
                        : [
                            { text: `${formatScore(comment.score)} pts` },
                            { text: formatRelativeTime(comment.createdAt) },
                          ]
                    }
                    detail={
                      <List.Item.Detail
                        markdown={buildCommentMarkdown(comment)}
                        metadata={
                          <List.Item.Detail.Metadata>
                            {comment.subreddit ? (
                              <List.Item.Detail.Metadata.Label title="Subreddit" text={`r/${comment.subreddit}`} />
                            ) : null}
                            {comment.linkTitle ? (
                              <List.Item.Detail.Metadata.Label
                                title="Thread"
                                text={truncateLine(comment.linkTitle, 80)}
                              />
                            ) : null}
                            <List.Item.Detail.Metadata.Label title="Score" text={`${formatScore(comment.score)} pts`} />
                            {comment.createdAt ? (
                              <List.Item.Detail.Metadata.Label
                                title="Posted"
                                text={formatRelativeTime(comment.createdAt)}
                              />
                            ) : null}
                          </List.Item.Detail.Metadata>
                        }
                      />
                    }
                    actions={
                      <ActionPanel>
                        {postRef ? (
                          <Action.Push
                            title="Open Parent Thread"
                            icon={Icon.Book}
                            target={<PostThreadView postRef={postRef} />}
                          />
                        ) : null}
                        <Action.OpenInBrowser title="Open Comment in Browser" url={openUrl} />
                        <Action.CopyToClipboard
                          title="Copy Comment Text"
                          content={comment.body}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action
                          title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "p")}
                          onAction={() => setShowDetail((prev) => !prev)}
                        />
                        <SessionUtilitySection onRefresh={handleRefresh} />
                      </ActionPanel>
                    }
                  />
                );
              }
              return null;
            })}
          </List.Section>
        </>
      )}
    </List>
  );
}
