import { useRef, useState } from "react";
import { Action, ActionPanel, Alert, Color, Detail, Icon, Toast, confirmAlert, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { getRedditClient } from "../lib/client";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatScore,
  formatShortDate,
  getErrorMessage,
  modShortcut,
  sanitizeUserMarkdown,
} from "../lib/format";
import { SessionUtilitySection } from "./CommonActions";

/** Pushed Detail view showing subreddit metadata, description, and subscription control. */
export function SubredditInfoView({ subreddit }: { subreddit: string }) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const [subscribedOverride, setSubscribedOverride] = useState<boolean | null>(null);

  const { data, isLoading, error, revalidate } = usePromise(
    async (subName: string) => {
      const client = getRedditClient();
      await client.syncSession(abortable.current?.signal);
      const info = await client.getSubredditInfo(subName, abortable.current?.signal);
      return {
        info,
        authenticated: client.hasAuthenticatedCredentials(),
      };
    },
    [subreddit],
    {
      abortable,
      failureToastOptions: { title: `Failed to load r/${subreddit}` },
    },
  );

  const info = data?.info;
  const authenticated = Boolean(data?.authenticated);
  const isSubscribed = subscribedOverride !== null ? subscribedOverride : Boolean(info?.subscribed);

  async function handleToggleSubscribe() {
    if (!info) return;
    if (isSubscribed) {
      const confirmed = await confirmAlert({
        title: `Unsubscribe from r/${info.name}?`,
        message: "Posts from this subreddit will no longer appear in your Home feed.",
        primaryAction: { title: "Unsubscribe", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
    }

    const nextState = !isSubscribed;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: nextState ? `Subscribing to r/${info.name}...` : `Unsubscribing from r/${info.name}...`,
    });
    try {
      await getRedditClient().setSubscribed(info.name, nextState);
      setSubscribedOverride(nextState);
      toast.style = Toast.Style.Success;
      toast.title = nextState ? `Subscribed to r/${info.name}` : `Unsubscribed from r/${info.name}`;
    } catch (err) {
      await showFailureToast(err, { title: "Subscription update failed" });
    }
  }

  let markdown: string;
  if (error && !info) {
    markdown = `## Failed to Load r/${escapeMarkdownText(subreddit)}\n\n${escapeMarkdownText(getErrorMessage(error))}`;
  } else if (!info) {
    markdown = `Loading **r/${escapeMarkdownText(subreddit)}**...`;
  } else {
    const blocks: string[] = [];
    blocks.push(`# ${escapeMarkdownText(info.prefixed)}`);
    if (info.title && info.title.toLowerCase() !== info.name.toLowerCase()) {
      blocks.push(`**${escapeMarkdownText(info.title)}**`);
    }
    if (info.publicDescription) {
      blocks.push(sanitizeUserMarkdown(info.publicDescription));
    }
    const rows: Array<[string, string]> = [
      ["Subscribers", info.subscribers !== undefined ? info.subscribers.toLocaleString("en-US") : "Unknown"],
      ["Active Now", info.activeUsers !== undefined ? info.activeUsers.toLocaleString("en-US") : "Unknown"],
      ["Created", formatShortDate(info.createdAt)],
      ["Community Type", info.subredditType || "public"],
      ["NSFW / 18+", info.nsfw ? "Yes" : "No"],
    ];
    blocks.push(buildKeyValueTable(rows, "Property", "Value"));
    if (info.description && info.description !== info.publicDescription) {
      const desc = sanitizeUserMarkdown(info.description);
      blocks.push(`### Community Description\n\n${desc.length > 3500 ? `${desc.slice(0, 3500)}\u2026` : desc}`);
    }
    markdown = blocks.join("\n\n");
  }

  return (
    <Detail
      navigationTitle={`r/${subreddit}`}
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        info ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Community" text={info.prefixed} />
            {info.subscribers !== undefined ? (
              <Detail.Metadata.Label title="Members" text={formatScore(info.subscribers)} />
            ) : null}
            {info.activeUsers !== undefined ? (
              <Detail.Metadata.Label title="Online" text={formatScore(info.activeUsers)} />
            ) : null}
            {authenticated ? (
              <Detail.Metadata.TagList title="Membership">
                <Detail.Metadata.TagList.Item
                  text={isSubscribed ? "Subscribed" : "Not Subscribed"}
                  color={isSubscribed ? Color.Green : Color.SecondaryText}
                />
              </Detail.Metadata.TagList>
            ) : null}
            <Detail.Metadata.Link title="URL" target={info.url} text={info.prefixed} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open Subreddit in Browser"
            url={info?.url || `https://www.reddit.com/r/${subreddit}/`}
          />
          <Action.CopyToClipboard
            title="Copy Subreddit URL"
            content={info?.url || `https://www.reddit.com/r/${subreddit}/`}
          />
          {authenticated && info && !isSubscribed ? (
            <ActionPanel.Section title="Community">
              <Action
                title="Subscribe"
                icon={Icon.PlusCircle}
                shortcut={modShortcut(["shift"], "s")}
                onAction={handleToggleSubscribe}
              />
            </ActionPanel.Section>
          ) : null}
          <SessionUtilitySection onRefresh={revalidate} />
          {authenticated && info && isSubscribed ? (
            <ActionPanel.Section title="Danger Zone">
              <Action
                title="Unsubscribe"
                icon={Icon.MinusCircle}
                style={Action.Style.Destructive}
                shortcut={modShortcut(["shift"], "s")}
                onAction={handleToggleSubscribe}
              />
            </ActionPanel.Section>
          ) : null}
        </ActionPanel>
      }
    />
  );
}
