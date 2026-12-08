import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { mippedClient } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import { useScopedRequestState, useSessionVersion } from "../lib/hooks";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatCount,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
  truncateText,
} from "../lib/markdown";
import type { SearchItem, UserProfile } from "../lib/types";
import { FORUM_BASE } from "../lib/urls";
import { ExtensionActionSection } from "./CommonActions";
import { StartDirectMessageForm } from "./DirectMessageViews";
import { ThreadReaderView } from "./ThreadReaderView";

interface UserContentViewProps {
  userId: number;
  username: string;
  contentType: "posts" | "threads";
}

function UserContentView({ userId, username, contentType }: UserContentViewProps) {
  const [page, setPage] = useState(1);
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);

  const requestKey = `${userId}|${contentType}|${page}|${sessionVersion}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (
      uid: number,
      type: "posts" | "threads",
      pg: number,
      ver: number,
    ): Promise<{ key: string; items: SearchItem[]; totalPages: number }> => {
      const key = `${uid}|${type}|${pg}|${ver}`;
      activeFetchKeyRef.current = key;
      const res = await mippedClient.getUserContent(uid, type, pg, abortable.current?.signal);
      return { key, items: res.items, totalPages: res.total_pages };
    },
    [userId, contentType, page, sessionVersion],
    {
      abortable,
      failureToastOptions: {
        title: `Failed to Load ${username}'s ${contentType === "threads" ? "Threads" : "Posts"}`,
      },
    },
  );

  const activeData = data?.key === requestKey ? data : undefined;
  const { activeError, isKeyLoading } = useScopedRequestState(
    requestKey,
    activeFetchKeyRef,
    data?.key,
    error,
    isLoading,
  );
  const items = activeData?.items ?? [];
  const totalPages = activeData?.totalPages ?? 1;
  const effectiveLoading = isKeyLoading(true);

  const label = contentType === "threads" ? "Threads" : "Posts";

  return (
    <List
      isLoading={effectiveLoading}
      navigationTitle={`${username} — ${label} (Page ${page}/${totalPages})`}
      searchBarPlaceholder={`Filter ${username}'s ${label.toLowerCase()}...`}
      isShowingDetail={items.length > 0}
    >
      {activeError && items.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : items.length === 0 && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Document}
          title={`No ${label} Found`}
          description={`${username} has no visible ${label.toLowerCase()} on this page.`}
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={`${username}'s ${label}`} subtitle={`Page ${page} of ${totalPages}`}>
          {items.map((item, idx) => {
            const title = item.prefix ? `[${item.prefix}] ${item.title}` : item.title;
            const md = sanitizeMarkdownForRaycast(
              [
                `### ${escapeMarkdownText(title)}`,
                item.snippet ? escapeMarkdownText(item.snippet) : "_No preview snippet available._",
              ].join("\n\n"),
            );
            return (
              <List.Item
                key={`usercontent-${item.post_id ?? item.thread_id ?? item.url}-${idx}`}
                title={truncateText(title, 76).text}
                subtitle={item.forum}
                icon={item.kind === "thread" ? Icon.TextDocument : Icon.Message}
                accessories={[
                  ...(item.post_number ? [{ tag: { value: item.post_number, color: Color.SecondaryText } }] : []),
                  ...(item.created_at ? [{ text: formatDisplayDate(item.created_at) }] : []),
                ]}
                detail={
                  <List.Item.Detail
                    markdown={md}
                    metadata={
                      <List.Item.Detail.Metadata>
                        {item.forum && <List.Item.Detail.Metadata.Label title="Forum" text={item.forum} />}
                        {item.created_at && (
                          <List.Item.Detail.Metadata.Label title="Date" text={formatDisplayDate(item.created_at)} />
                        )}
                        {item.post_number && <List.Item.Detail.Metadata.Label title="Post" text={item.post_number} />}
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Thread">
                      <Action.Push
                        title="Open Thread Reader"
                        icon={Icon.Book}
                        target={
                          <ThreadReaderView threadRef={item.url} focusPostId={item.post_id} titleHint={item.title} />
                        }
                      />
                      <Action.OpenInBrowser title="Open in Browser" url={item.url} />
                      <Action.CopyToClipboard
                        title="Copy URL"
                        content={item.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Pagination">
                      {page < totalPages && (
                        <Action
                          title="Next Page"
                          icon={Icon.ArrowRight}
                          shortcut={modShortcut(["shift"], "arrowRight")}
                          onAction={() => setPage((p) => Math.min(totalPages, p + 1))}
                        />
                      )}
                      {page > 1 && (
                        <Action
                          title="Previous Page"
                          icon={Icon.ArrowLeft}
                          shortcut={modShortcut(["shift"], "arrowLeft")}
                          onAction={() => setPage((p) => Math.max(1, p - 1))}
                        />
                      )}
                    </ActionPanel.Section>
                    <ExtensionActionSection onRefresh={revalidate} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

interface UserProfileViewProps {
  userRef: string | number;
  usernameHint?: string;
}

export function UserProfileView({ userRef, usernameHint }: UserProfileViewProps) {
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);

  const {
    data: profile,
    error,
    isLoading,
    revalidate,
  } = usePromise(
    async (ref: string | number, ver: number): Promise<UserProfile> => {
      void ver;
      return mippedClient.getUserProfile(ref, abortable.current?.signal);
    },
    [userRef, sessionVersion],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Member Profile",
      },
    },
  );

  const displayName = profile?.username || usernameHint || String(userRef);
  const profileUrl = profile?.url || (typeof userRef === "number" ? `${FORUM_BASE}members/${userRef}/` : FORUM_BASE);

  let markdown = "";
  if (error && !profile) {
    const desc = getErrorDescription(error);
    markdown = sanitizeMarkdownForRaycast(
      `## ${escapeMarkdownText(desc.title)}\n\n${escapeMarkdownText(desc.message)}`,
    );
  } else if (profile) {
    const sections: string[] = [`# ${escapeMarkdownText(profile.username)}`];
    if (profile.user_title) {
      sections.push(`*${escapeMarkdownText(profile.user_title)}*`);
    }

    const statRows: Array<[string, string]> = [
      ["Messages", formatCount(profile.messages)],
      ["Reactions", formatCount(profile.reactions)],
      ["Reputation", formatCount(profile.reputation)],
      ["Trophy Points", formatCount(profile.points)],
    ];
    if (profile.days_registered !== undefined) {
      statRows.push(["Days Registered", formatCount(profile.days_registered)]);
    }
    sections.push(buildKeyValueTable(statRows, "Statistic", "Value"));

    if (profile.about && Object.keys(profile.about).length > 0) {
      const aboutRows: Array<[string, string]> = [];
      let bioText = "";
      for (const [k, v] of Object.entries(profile.about)) {
        if (k === "About") {
          bioText = v;
        } else {
          aboutRows.push([k, escapeMarkdownText(v)]);
        }
      }
      if (aboutRows.length > 0) {
        sections.push("### Profile Details\n\n" + buildKeyValueTable(aboutRows, "Field", "Details"));
      }
      if (bioText) {
        sections.push("### About\n\n" + bioText);
      }
    }

    markdown = sanitizeMarkdownForRaycast(sections.join("\n\n"));
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`Member: ${displayName}`}
      markdown={markdown}
      metadata={
        profile ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Username" text={profile.username} />
            {profile.user_id > 0 && <Detail.Metadata.Label title="Member ID" text={String(profile.user_id)} />}
            {profile.user_title && <Detail.Metadata.Label title="Title" text={profile.user_title} />}
            {profile.registered_date && <Detail.Metadata.Label title="Joined" text={profile.registered_date} />}
            {profile.last_activity && <Detail.Metadata.Label title="Last Seen" text={profile.last_activity} />}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Messages" text={formatCount(profile.messages)} />
            <Detail.Metadata.Label title="Reactions" text={formatCount(profile.reactions)} />
            <Detail.Metadata.Label title="Reputation" text={formatCount(profile.reputation)} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Member">
            {profile && profile.user_id > 0 && (
              <>
                <Action.Push
                  title="View Recent Posts"
                  icon={Icon.Message}
                  target={<UserContentView userId={profile.user_id} username={profile.username} contentType="posts" />}
                />
                <Action.Push
                  title="View Started Threads"
                  icon={Icon.TextDocument}
                  target={
                    <UserContentView userId={profile.user_id} username={profile.username} contentType="threads" />
                  }
                />
              </>
            )}
            <Action.OpenInBrowser
              title="Open Profile in Browser"
              url={profileUrl}
              shortcut={profile && profile.user_id > 0 ? Keyboard.Shortcut.Common.Open : undefined}
            />
            <Action.CopyToClipboard
              title="Copy Profile URL"
              content={profileUrl}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            {profile && (
              <Action.Push
                title="Send Direct Message"
                icon={Icon.Envelope}
                shortcut={modShortcut(["shift"], "n")}
                target={<StartDirectMessageForm initialRecipient={profile.username} />}
              />
            )}
          </ActionPanel.Section>
          <ExtensionActionSection onRefresh={revalidate} />
        </ActionPanel>
      }
    />
  );
}
