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
import { showFailureToast, usePromise } from "@raycast/utils";
import { createHash } from "node:crypto";
import { TinkererApiClient, TinkererApiError } from "../api/client";
import { TinkererCommunity } from "../api/community";
import { discussionRows } from "../lib/discussions";

async function readDiscussions(baseUrl: string, apiKey: string) {
  const community = new TinkererCommunity(new TinkererApiClient({ baseUrl, apiKey }));
  return discussionRows((await community.feed(8)).posts);
}

async function openFeed() {
  try {
    await launchCommand({ name: "browse-feed", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Browse Feed" });
  }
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
  const { discussionFilter, discussionLayout, discussionShowAuthor, discussionShowReplies } =
    getPreferenceValues<Preferences>();
  const rows = data?.filter((row) => discussionFilter !== "replies" || (row.replies ?? 0) > 0);
  const denied = error instanceof TinkererApiError && (error.status === 401 || error.status === 403);
  const setup = !configured || denied;
  const empty = demoMode
    ? "Screenshot Demo Mode is on"
    : setup
      ? "Check your club API key"
      : error
        ? "Club feed unavailable"
        : discussionFilter === "replies"
          ? "No recent discussions with replies"
          : "No recent discussions";
  return (
    <Widget.List
      layout={discussionLayout === "rows" ? "rows" : "tiles"}
      isLoading={configured && isLoading}
      actions={
        <ActionPanel>
          {setup && <Action title="Configure Club Access" icon={Icon.Gear} onAction={openExtensionPreferences} />}
          {!demoMode && <Action title="Browse Feed" icon={Icon.List} onAction={openFeed} />}
          {configured && <Action title="Refresh Discussions" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {!setup && <Action title="Widget Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />}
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
        rows?.map((row) => (
          <Widget.List.Item
            key={row.id}
            id={row.id}
            title={row.title}
            accessories={[
              ...(discussionShowAuthor !== false && row.author ? [{ icon: Icon.Person, tooltip: row.author }] : []),
              ...(discussionShowReplies !== false && row.replies !== undefined && row.replies > 0
                ? [
                    {
                      text: String(row.replies),
                      icon: Icon.SpeechBubble,
                      tooltip: row.replies === 1 ? "1 reply" : row.replies + " replies",
                    },
                  ]
                : []),
            ]}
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
