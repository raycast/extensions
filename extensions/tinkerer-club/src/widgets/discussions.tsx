import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { createHash } from "node:crypto";
import { TinkererApiError } from "../api/client";
import { TinkererCommunity } from "../api/community";
import { getApiClient } from "../api/preferences";
import { discussionRows } from "../lib/discussions";

async function readDiscussions() {
  const community = new TinkererCommunity(getApiClient());
  return discussionRows((await community.feed(8)).posts);
}

function openFeed() {
  return launchCommand({ name: "browse-feed", type: LaunchType.UserInitiated });
}

export default function Discussions() {
  const { baseUrl, authorizationValue, demoMode } = getPreferenceValues<Preferences>();
  const scope = createHash("sha256")
    .update(JSON.stringify([baseUrl, demoMode ? "demo" : authorizationValue, Boolean(demoMode)]))
    .digest("hex");
  return (
    <DiscussionCard key={scope} configured={Boolean(demoMode || authorizationValue?.trim())} demo={Boolean(demoMode)} />
  );
}

function DiscussionCard({ configured, demo }: { configured: boolean; demo: boolean }) {
  const { data, error, isLoading, revalidate } = usePromise(readDiscussions, [], {
    execute: configured,
    onError: () => {},
  });
  const denied = error instanceof TinkererApiError && (error.status === 401 || error.status === 403);
  const setup = !configured || denied;
  const empty = setup
    ? "Check your club API key"
    : error
      ? "Club feed unavailable"
      : demo
        ? "No demo discussions"
        : "No recent discussions";
  return (
    <Widget.List
      layout="rows"
      isLoading={configured && isLoading}
      actions={
        <ActionPanel>
          {setup && <Action title="Configure Club Access" icon={Icon.Gear} onAction={openExtensionPreferences} />}
          <Action title="Browse Feed" icon={Icon.List} onAction={openFeed} />
          {configured && <Action title="Refresh Discussions" icon={Icon.ArrowClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={empty}
        subtitle={
          setup ? "Open extension preferences" : error ? "Refresh to try again" : "Browse Feed for other updates"
        }
      />
      {configured &&
        !error &&
        data?.map((row) => (
          <Widget.List.Item
            key={row.id}
            id={row.id}
            title={row.title}
            subtitle={demo ? `Demo · ${row.author}` : row.author}
            accessories={
              row.replies !== undefined
                ? [{ text: String(row.replies), icon: Icon.SpeechBubble, tooltip: "Replies" }]
                : []
            }
            actions={
              <ActionPanel>
                {row.url && !demo ? (
                  <Action.OpenInBrowser title="Open Discussion" url={row.url} />
                ) : (
                  <Action title="Browse Feed" icon={Icon.List} onAction={openFeed} />
                )}
              </ActionPanel>
            }
          />
        ))}
    </Widget.List>
  );
}
