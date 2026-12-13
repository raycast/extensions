import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useRef, useState } from "react";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatRelativeTime,
  formatScore,
  formatShortDate,
  getErrorMessage,
  modShortcut,
  truncateLine,
} from "../oauth/format";
import { useScopedError } from "../oauth/hooks";
import { getRedditOAuthClient } from "../oauth/redditOAuthClient";
import type { RedditActivityItem, RedditUser } from "../oauth/types";
import { normalizeUsername } from "../oauth/urls";
import {
  AccountUtilitySection,
  CommentFullDetailView,
  PostFullDetailView,
  buildCommentMarkdown,
  buildPostPreviewMarkdown,
} from "./CommonActions";
import { PostThreadView } from "./PostThreadView";

type PublicUserTab = "overview" | "submitted" | "comments";

export interface UserProfileViewProps {
  username: string;
}

function buildUserHeaderMarkdown(user: RedditUser): string {
  const parts: string[] = [];
  parts.push(`# u/${escapeMarkdownText(user.username)}`);
  if (user.displayName) {
    parts.push(`*${escapeMarkdownText(user.displayName)}*`);
  }

  const rows: Array<[string, string]> = [];
  if (user.totalKarma !== undefined) rows.push(["Total Karma", formatScore(user.totalKarma)]);
  if (user.postKarma !== undefined) rows.push(["Post Karma", formatScore(user.postKarma)]);
  if (user.commentKarma !== undefined) rows.push(["Comment Karma", formatScore(user.commentKarma)]);
  if (user.createdAt) rows.push(["Account Created", formatShortDate(user.createdAt)]);

  const flags: string[] = [];
  if (user.isMod) flags.push("Moderator");
  if (user.isEmployee) flags.push("Reddit Admin");
  if (user.verified) flags.push("Verified");
  if (user.suspended) flags.push("Suspended");
  if (user.nsfw) flags.push("NSFW Profile");
  if (flags.length > 0) rows.push(["Badges", flags.join(" \u00b7 ")]);

  if (rows.length > 0) {
    parts.push(buildKeyValueTable(rows, "Profile", "Details"));
  } else {
    parts.push("Sign in via **Reddit Account** to view karma breakdown, bio, and full profile metadata.");
  }

  if (user.bio) {
    parts.push(`> ${escapeMarkdownText(user.bio)}`);
  }

  return parts.join("\n\n");
}

function safeNormalizeUsername(raw: string): { cleanUser: string; invalidReason?: string } {
  try {
    return { cleanUser: normalizeUsername(raw) };
  } catch (err) {
    return {
      cleanUser: "",
      invalidReason: getErrorMessage(err, `Invalid Reddit username: "${raw}"`),
    };
  }
}

export function UserProfileView({ username }: UserProfileViewProps) {
  const { cleanUser, invalidReason } = safeNormalizeUsername(username);
  const [tab, setTab] = useState<PublicUserTab>("overview");
  const [isShowingDetail, setIsShowingDetail] = useState(true);
  const profileKeyRef = useRef(cleanUser);
  const activityKey = `${cleanUser}:${tab}`;
  const activityKeyRef = useRef(activityKey);
  const profileAbortRef = useRef<AbortController | undefined>(undefined);
  const activityAbortRef = useRef<AbortController | undefined>(undefined);
  const forceRefreshActivityRef = useRef(false);

  const {
    data: profile,
    isLoading: isProfileLoading,
    error: profileError,
    revalidate: revalidateProfile,
  } = usePromise(
    async (user: string) => {
      profileKeyRef.current = user;
      return getRedditOAuthClient().getUserProfile(user, profileAbortRef.current?.signal);
    },
    [cleanUser],
    {
      execute: !invalidReason && Boolean(cleanUser),
      abortable: profileAbortRef,
      failureToastOptions: {
        title: cleanUser ? `Failed to Load u/${cleanUser}` : "Failed to Load User",
      },
    },
  );

  const {
    data: activity,
    isLoading: isActivityLoading,
    error: activityError,
    revalidate: revalidateActivity,
    pagination,
  } = usePromise(
    (user: string, selectedTab: PublicUserTab) => async (options: { cursor?: string }) => {
      activityKeyRef.current = `${user}:${selectedTab}`;
      const forceRefresh = forceRefreshActivityRef.current;
      forceRefreshActivityRef.current = false;
      const page = await getRedditOAuthClient().getUserActivity({
        username: user,
        tab: selectedTab,
        limit: 25,
        after: options.cursor,
        forceRefresh,
        signal: activityAbortRef.current?.signal,
      });
      return {
        data: page.items,
        hasMore: page.hasMore,
        cursor: page.after,
      };
    },
    [cleanUser, tab],
    {
      execute: !invalidReason && Boolean(cleanUser),
      abortable: activityAbortRef,
      failureToastOptions: {
        title: cleanUser ? `Failed to Load u/${cleanUser} Activity` : "Failed to Load User Activity",
      },
    },
  );

  const scopedProfileError = useScopedError(cleanUser, profileError, isProfileLoading, profileKeyRef);
  const scopedActivityError = useScopedError(activityKey, activityError, isActivityLoading, activityKeyRef);
  const items: RedditActivityItem[] = useMemo(() => activity ?? [], [activity]);

  if (invalidReason || !cleanUser) {
    return (
      <List navigationTitle="Invalid User">
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Invalid Reddit Username"
          description={invalidReason ?? "The provided username is not valid."}
          actions={
            <ActionPanel>
              <AccountUtilitySection isPrimarySection />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const handleRefresh = () => {
    forceRefreshActivityRef.current = true;
    void revalidateProfile();
    void revalidateActivity();
  };

  const profileUrl = profile?.url ?? `https://www.reddit.com/user/${cleanUser}`;

  return (
    <List
      isLoading={isProfileLoading || isActivityLoading}
      isShowingDetail={isShowingDetail}
      navigationTitle={`u/${cleanUser}`}
      searchBarPlaceholder={`Filter u/${cleanUser}'s activity...`}
      pagination={pagination}
      searchBarAccessory={
        <List.Dropdown tooltip="Activity Tab" value={tab} onChange={(val) => setTab(val as PublicUserTab)}>
          <List.Dropdown.Item title="Overview" value="overview" icon={Icon.BulletPoints} />
          <List.Dropdown.Item title="Posts" value="submitted" icon={Icon.Document} />
          <List.Dropdown.Item title="Comments" value="comments" icon={Icon.Message} />
        </List.Dropdown>
      }
    >
      {profile && (
        <List.Section title="Profile">
          <List.Item
            id={`profile-${cleanUser}`}
            title={`u/${profile.username}`}
            subtitle={profile.totalKarma !== undefined ? `${formatScore(profile.totalKarma)} karma` : undefined}
            icon={profile.avatar ? { source: profile.avatar } : Icon.PersonCircle}
            detail={<List.Item.Detail markdown={buildUserHeaderMarkdown(profile)} />}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser title="Open Profile on Reddit" url={profileUrl} icon={Icon.Globe} />
                  <Action.CopyToClipboard
                    title="Copy Profile Link"
                    content={profileUrl}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action
                    title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                    icon={Icon.Sidebar}
                    shortcut={modShortcut(["shift"], "d")}
                    onAction={() => setIsShowingDetail((prev) => !prev)}
                  />
                </ActionPanel.Section>
                <AccountUtilitySection onRefresh={handleRefresh} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {scopedProfileError && !profile && (
        <List.Section title="Profile Error">
          <List.Item
            id="profile-error"
            title="Could Not Load Profile"
            subtitle={getErrorMessage(scopedProfileError)}
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            detail={
              <List.Item.Detail
                markdown={`### Profile Load Failed\n\n${escapeMarkdownText(getErrorMessage(scopedProfileError))}`}
              />
            }
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
                <AccountUtilitySection />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {scopedActivityError && (
        <List.Section title="Activity Error">
          <List.Item
            id="activity-error"
            title="Could Not Load Activity"
            subtitle={getErrorMessage(scopedActivityError)}
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            detail={
              <List.Item.Detail
                markdown={`### Activity Load Failed\n\n${escapeMarkdownText(getErrorMessage(scopedActivityError))}`}
              />
            }
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
                <AccountUtilitySection />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {items.length > 0 && (
        <List.Section title={`Activity (${items.length})`}>
          {items.map((item, idx) => {
            if (item.kind === "post" && item.post) {
              const post = item.post;
              return (
                <List.Item
                  key={`post-${post.fullname}-${idx}`}
                  title={post.title}
                  subtitle={!isShowingDetail ? `r/${post.subreddit}` : undefined}
                  icon={Icon.Document}
                  accessories={[
                    ...(post.score !== undefined ? [{ text: formatScore(post.score), tooltip: "Score" }] : []),
                    ...(post.createdAt ? [{ text: formatRelativeTime(post.createdAt) }] : []),
                  ]}
                  detail={<List.Item.Detail markdown={buildPostPreviewMarkdown(post)} />}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        <Action.Push
                          title="Read Thread & Comments"
                          icon={Icon.Message}
                          target={<PostThreadView postRef={post.permalink} initialPost={post} />}
                        />
                        <Action.OpenInBrowser title="Open Post on Reddit" url={post.permalink} icon={Icon.Globe} />
                        <Action.Push
                          title="Read Full Post"
                          icon={Icon.Text}
                          shortcut={modShortcut([], "o")}
                          target={<PostFullDetailView post={post} />}
                        />
                        <Action.CopyToClipboard
                          title="Copy Post Link"
                          content={post.permalink}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action
                          title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "d")}
                          onAction={() => setIsShowingDetail((prev) => !prev)}
                        />
                      </ActionPanel.Section>
                      <AccountUtilitySection onRefresh={handleRefresh} />
                    </ActionPanel>
                  }
                />
              );
            }

            if (item.kind === "comment" && item.comment) {
              const comment = item.comment;
              const threadRef = comment.permalink || comment.linkId;
              return (
                <List.Item
                  key={`comment-${comment.fullname}-${idx}`}
                  title={truncateLine(comment.body || "[empty comment]", 90)}
                  subtitle={!isShowingDetail && comment.subreddit ? `r/${comment.subreddit}` : undefined}
                  icon={Icon.Message}
                  accessories={[
                    ...(comment.score !== undefined ? [{ text: formatScore(comment.score), tooltip: "Score" }] : []),
                    ...(comment.createdAt ? [{ text: formatRelativeTime(comment.createdAt) }] : []),
                  ]}
                  detail={<List.Item.Detail markdown={buildCommentMarkdown(comment)} />}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        {threadRef && (
                          <Action.Push
                            title="Read Thread & Comments"
                            icon={Icon.Message}
                            target={<PostThreadView postRef={threadRef} />}
                          />
                        )}
                        {comment.permalink && (
                          <Action.OpenInBrowser
                            title="Open Comment on Reddit"
                            url={comment.permalink}
                            icon={Icon.Globe}
                          />
                        )}
                        <Action.Push
                          title="Read Full Comment"
                          icon={Icon.Text}
                          shortcut={threadRef || comment.permalink ? modShortcut([], "o") : undefined}
                          target={<CommentFullDetailView comment={comment} />}
                        />
                        <Action.CopyToClipboard
                          title="Copy Comment Text"
                          content={comment.body}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action
                          title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "d")}
                          onAction={() => setIsShowingDetail((prev) => !prev)}
                        />
                      </ActionPanel.Section>
                      <AccountUtilitySection onRefresh={handleRefresh} />
                    </ActionPanel>
                  }
                />
              );
            }

            return null;
          })}
        </List.Section>
      )}

      {!isActivityLoading && !scopedActivityError && items.length === 0 && (profile || scopedProfileError) && (
        <List.Section title="Activity">
          <List.Item
            id="no-activity"
            title="No Activity Found"
            subtitle={!isShowingDetail ? `No visible items in u/${cleanUser}'s ${tab} tab.` : undefined}
            icon={Icon.Tray}
            detail={
              <List.Item.Detail
                markdown={`### No Activity Found\n\nNo visible items were returned in **u/${escapeMarkdownText(cleanUser)}**'s ${escapeMarkdownText(tab)} tab.`}
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser title="Open Profile on Reddit" url={profileUrl} icon={Icon.Globe} />
                  <Action
                    title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                    icon={Icon.Sidebar}
                    shortcut={modShortcut(["shift"], "d")}
                    onAction={() => setIsShowingDetail((prev) => !prev)}
                  />
                </ActionPanel.Section>
                <AccountUtilitySection onRefresh={handleRefresh} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {!isProfileLoading &&
        !isActivityLoading &&
        !profile &&
        !scopedProfileError &&
        !scopedActivityError &&
        items.length === 0 && (
          <List.EmptyView
            icon={Icon.PersonCircle}
            title="No Activity Found"
            description={`No visible items in u/${cleanUser}'s ${tab} tab.`}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Profile on Reddit" url={profileUrl} icon={Icon.Globe} />
                <AccountUtilitySection onRefresh={handleRefresh} />
              </ActionPanel>
            }
          />
        )}
    </List>
  );
}
