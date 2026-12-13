import { Action, ActionPanel, Alert, Detail, Icon, Keyboard, Toast, confirmAlert, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatScore,
  formatShortDate,
  getErrorMessage,
  modShortcut,
  sanitizeUserMarkdown,
} from "../oauth/format";
import { useScopedError } from "../oauth/hooks";
import { getValidAccessToken } from "../oauth/redditAuth";
import { getRedditOAuthClient } from "../oauth/redditOAuthClient";
import type { RedditSubreddit } from "../oauth/types";
import { normalizeSubreddit } from "../oauth/urls";
import { AccountUtilitySection, openRedditAccountCommand } from "./CommonActions";

export interface SubredditInfoViewProps {
  subreddit: string;
  onBrowseSubreddit?: (subreddit: string) => void;
}

function buildSubredditMarkdown(info: RedditSubreddit): string {
  const parts: string[] = [];
  parts.push(`# ${escapeMarkdownText(info.prefixed)}`);
  if (info.title && info.title.toLowerCase() !== info.name.toLowerCase()) {
    parts.push(`*${escapeMarkdownText(info.title)}*`);
  }

  const rows: Array<[string, string]> = [];
  if (info.subscribers !== undefined) rows.push(["Members", formatScore(info.subscribers)]);
  if (info.activeUsers !== undefined) rows.push(["Active Now", formatScore(info.activeUsers)]);
  if (info.createdAt) rows.push(["Created", formatShortDate(info.createdAt)]);
  if (info.subredditType) rows.push(["Access", escapeMarkdownText(info.subredditType)]);
  if (info.nsfw) rows.push(["Content", "NSFW (18+)"]);
  if (info.quarantine) rows.push(["Status", "Quarantined"]);
  if (info.subscribed !== undefined) rows.push(["Membership", info.subscribed ? "Subscribed" : "Not Subscribed"]);
  if (info.isModerator) rows.push(["Role", "Moderator"]);

  if (rows.length > 0) {
    parts.push(buildKeyValueTable(rows, "Community", "Details"));
  }

  if (info.publicDescription) {
    parts.push("## About");
    parts.push(sanitizeUserMarkdown(info.publicDescription));
  }

  if (info.description && info.description !== info.publicDescription) {
    const trimmed =
      info.description.length > 3_500 ? `${info.description.slice(0, 3_500)}\n\n\u2026` : info.description;
    parts.push("## Sidebar & Rules");
    parts.push(sanitizeUserMarkdown(trimmed));
  }

  return parts.join("\n\n");
}

function safeNormalizeSingleSubreddit(raw: string): { cleanSub: string; invalidReason?: string } {
  try {
    return { cleanSub: normalizeSubreddit(raw, { allowMulti: false }) };
  } catch (err) {
    return {
      cleanSub: "",
      invalidReason: getErrorMessage(err, `Invalid subreddit name: "${raw}"`),
    };
  }
}

export function SubredditInfoView({ subreddit, onBrowseSubreddit }: SubredditInfoViewProps) {
  const { cleanSub, invalidReason } = safeNormalizeSingleSubreddit(subreddit);
  const [subscribedOverride, setSubscribedOverride] = useState<boolean | undefined>(undefined);
  const [isToggling, setIsToggling] = useState(false);
  const activeKeyRef = useRef(cleanSub);
  const infoAbortRef = useRef<AbortController | undefined>(undefined);

  const { data, isLoading, error, revalidate } = usePromise(
    async (sub: string) => {
      activeKeyRef.current = sub;
      const signal = infoAbortRef.current?.signal;
      const token = await getValidAccessToken(signal);
      if (!token) {
        return { signedIn: false as const, info: null };
      }
      const info = await getRedditOAuthClient().getSubredditInfo(sub, signal);
      return { signedIn: true as const, info };
    },
    [cleanSub],
    {
      execute: !invalidReason && Boolean(cleanSub),
      abortable: infoAbortRef,
      failureToastOptions: {
        title: cleanSub ? `Failed to Load r/${cleanSub}` : "Failed to Load Subreddit",
      },
    },
  );

  const scopedError = useScopedError(cleanSub, error, isLoading, activeKeyRef);

  if (invalidReason || !cleanSub) {
    return (
      <Detail
        navigationTitle="Invalid Subreddit"
        markdown={`# Invalid Subreddit\n\n${escapeMarkdownText(invalidReason ?? "Enter a single valid subreddit name to inspect community info.")}`}
        actions={
          <ActionPanel>
            <AccountUtilitySection isPrimarySection />
          </ActionPanel>
        }
      />
    );
  }
  const info = data?.info ?? null;
  const signedIn = data?.signedIn ?? false;
  const isSubscribed = subscribedOverride !== undefined ? subscribedOverride : Boolean(info?.subscribed);
  const subUrl = info?.url ?? `https://www.reddit.com/r/${cleanSub}/`;

  const handleSubscribe = async () => {
    if (isToggling) return;
    setIsToggling(true);
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: `Subscribing to r/${cleanSub}...` });
      await getRedditOAuthClient().setSubscribed(cleanSub, true);
      setSubscribedOverride(true);
      toast.style = Toast.Style.Success;
      toast.title = `Subscribed to r/${cleanSub}`;
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Subscribe" });
    } finally {
      setIsToggling(false);
    }
  };

  const handleUnsubscribe = async () => {
    if (isToggling) return;
    const confirmed = await confirmAlert({
      title: `Unsubscribe from r/${cleanSub}?`,
      message: "You will stop seeing posts from this community in your Home feed.",
      primaryAction: {
        title: "Unsubscribe",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    setIsToggling(true);
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: `Unsubscribing from r/${cleanSub}...` });
      await getRedditOAuthClient().setSubscribed(cleanSub, false);
      setSubscribedOverride(false);
      toast.style = Toast.Style.Success;
      toast.title = `Unsubscribed from r/${cleanSub}`;
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Unsubscribe" });
    } finally {
      setIsToggling(false);
    }
  };

  let markdown: string;
  if (scopedError) {
    markdown = `# Could Not Load r/${escapeMarkdownText(cleanSub)}\n\n${escapeMarkdownText(getErrorMessage(scopedError))}`;
  } else if (!isLoading && data && !signedIn) {
    markdown = [
      `# r/${escapeMarkdownText(cleanSub)}`,
      "Detailed subreddit metadata, subscriber counts, and membership controls use Reddit's official OAuth2 API.",
      buildKeyValueTable(
        [
          ["Subreddit URL", `[reddit.com/r/${escapeMarkdownText(cleanSub)}](${subUrl})`],
          ["Status", "Signed out (Public Atom RSS mode)"],
          ["Next Step", "Open Reddit Account to sign in with official Reddit OAuth2."],
        ],
        "Community",
        "Details",
      ),
    ].join("\n\n");
  } else if (info) {
    markdown = buildSubredditMarkdown({ ...info, subscribed: isSubscribed });
  } else {
    markdown = `Loading **r/${escapeMarkdownText(cleanSub)}**\u2026`;
  }

  return (
    <Detail
      isLoading={isLoading || isToggling}
      navigationTitle={`r/${cleanSub}`}
      markdown={markdown}
      metadata={
        info ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Community" text={info.prefixed} />
            {info.subscribers !== undefined && (
              <Detail.Metadata.Label title="Members" text={formatScore(info.subscribers)} />
            )}
            {info.activeUsers !== undefined && (
              <Detail.Metadata.Label title="Active Now" text={formatScore(info.activeUsers)} />
            )}
            {info.createdAt && <Detail.Metadata.Label title="Created" text={formatShortDate(info.createdAt)} />}
            <Detail.Metadata.Label title="Membership" text={isSubscribed ? "Subscribed" : "Not Subscribed"} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Link title="Reddit" target={subUrl} text={`r/${cleanSub}`} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {onBrowseSubreddit && (
              <Action title="Browse Subreddit" icon={Icon.List} onAction={() => onBrowseSubreddit(cleanSub)} />
            )}
            <Action.OpenInBrowser title="Open Subreddit in Browser" url={subUrl} icon={Icon.Globe} />
            <Action.CopyToClipboard
              title="Copy Subreddit Link"
              content={subUrl}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>

          {signedIn && !isSubscribed && info && (
            <ActionPanel.Section title="Membership">
              <Action
                title="Subscribe to Subreddit"
                icon={Icon.PlusCircle}
                shortcut={modShortcut(["shift"], "s")}
                onAction={handleSubscribe}
              />
            </ActionPanel.Section>
          )}

          {!signedIn && !isLoading && (
            <ActionPanel.Section title="Account">
              <Action
                title="Sign in with Reddit"
                icon={Icon.PersonCircle}
                onAction={() => {
                  void openRedditAccountCommand();
                }}
              />
            </ActionPanel.Section>
          )}

          <AccountUtilitySection onRefresh={revalidate} />

          {signedIn && isSubscribed && info && (
            <ActionPanel.Section title="Danger Zone">
              <Action
                title="Unsubscribe from Subreddit"
                icon={Icon.MinusCircle}
                style={Action.Style.Destructive}
                onAction={handleUnsubscribe}
              />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}
