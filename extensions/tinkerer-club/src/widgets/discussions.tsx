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
import { TinkererApiClient, TinkererApiError } from "../api/client";
import { TinkererCommunity } from "../api/community";
import { discussionRows } from "../lib/discussions";

async function readDiscussions(baseUrl: string, apiKey: string) {
  const community = new TinkererCommunity(new TinkererApiClient({ baseUrl, apiKey }));
  return discussionRows((await community.feed(8)).posts);
}

function openFeed() {
  return launchCommand({ name: "browse-feed", type: LaunchType.UserInitiated });
}

export default function Discussions() {
  const { baseUrl, authorizationValue, demoMode } = getPreferenceValues<Preferences>();
  const apiKey = authorizationValue?.trim() ?? "";
  const scope = createHash("sha256")
    .update(JSON.stringify([baseUrl, apiKey, Boolean(demoMode)]))
    .digest("hex");
  return <DiscussionCard key={scope} baseUrl={baseUrl} apiKey={apiKey} demoMode={Boolean(demoMode)} />;
}

function DiscussionCard({ baseUrl, apiKey, demoMode }: { baseUrl: string; apiKey: string; demoMode: boolean }) {
  const configured = Boolean(apiKey) && !demoMode;
  const { data, error, isLoading, revalidate } = usePromise(readDiscussions, [baseUrl, apiKey], {
    execute: configured,
    onError: () => {},
  });
  const denied = error instanceof TinkererApiError && (error.status === 401 || error.status === 403);
  const setup = !configured || denied;
  const empty = demoMode
    ? "Screenshot Demo Mode is on"
    : setup
      ? "Check your club API key"
      : error
        ? "Club feed unavailable"
        : "No recent discussions";
  return (
    <Widget.List
      layout="rows"
      isLoading={configured && isLoading}
      actions={
        <ActionPanel>
          {setup && <Action title="Configure Club Access" icon={Icon.Gear} onAction={openExtensionPreferences} />}
          {!demoMode && <Action title="Browse Feed" icon={Icon.List} onAction={openFeed} />}
          {configured && <Action title="Refresh Discussions" icon={Icon.ArrowClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={empty}
        subtitle={
          demoMode
            ? "Turn it off to see live discussions"
            : setup
              ? "Open extension preferences"
              : error
                ? "Refresh to try again"
                : "Browse Feed for other updates"
        }
      />
      {configured &&
        !error &&
        data?.map((row) => (
          <Widget.List.Item
            key={row.id}
            id={row.id}
            title={row.title}
            subtitle={row.author}
            accessories={
              row.replies !== undefined
                ? [{ text: String(row.replies), icon: Icon.SpeechBubble, tooltip: "Replies" }]
                : []
            }
            actions={
              <ActionPanel>
                {row.url ? (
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
