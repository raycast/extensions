import { URL } from "node:url";

import { Action, ActionPanel, Cache, Color, Icon, launchCommand, LaunchType, open, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { resolveWalkDestination } from "../the-forest";
import { getWalkHistory, recordWalk } from "../walk-history";

const RECENT = 3;
const cache = new Cache();

function siteName(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** One walk destination per local day, so refreshes don't keep asking The Forest for new sites. */
async function todaysSite(): Promise<string | undefined> {
  const today = new Date().toLocaleDateString("en-CA");
  const stored = cache.get("todays-site");
  if (stored) {
    const { day, url } = JSON.parse(stored) as { day: string; url: string };
    if (day === today) return url;
  }
  try {
    const url = await resolveWalkDestination();
    cache.set("todays-site", JSON.stringify({ day: today, url }));
    return url;
  } catch {
    return undefined;
  }
}

async function loadWalks() {
  const [today, history] = await Promise.all([todaysSite(), getWalkHistory()]);
  return { today, recent: history.filter((entry) => entry.url !== today).slice(0, RECENT) };
}

export default function ForestWalks() {
  const { data, isLoading, revalidate } = useCachedPromise(loadWalks, []);

  return (
    <Widget.List
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Go for a Walk"
            icon={Icon.Leaf}
            onAction={() => launchCommand({ name: "go-to-a-random-site", type: LaunchType.UserInitiated })}
          />
          <Action
            title="View Walk History"
            icon={Icon.Clock}
            onAction={() => launchCommand({ name: "view-walk-history", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {data?.today && (
        <Widget.List.Item
          id="today"
          title={siteName(data.today)}
          subtitle="Today's Site"
          icon={{ source: Icon.Leaf, tintColor: Color.Green }}
          actions={
            <ActionPanel>
              <Action
                title="Open Website"
                icon={Icon.Globe}
                onAction={async () => {
                  const url = data.today as string;
                  await recordWalk(url).catch(() => undefined);
                  await open(url);
                  revalidate();
                }}
              />
              <Action.CopyToClipboard title="Copy Website URL" content={data.today} />
            </ActionPanel>
          }
        />
      )}
      {data?.recent.map((entry) => (
        <Widget.List.Item
          key={entry.id}
          id={entry.id}
          title={siteName(entry.url)}
          subtitle={`Walked ${new Date(entry.walkedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`}
          icon={Icon.Globe}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={entry.url} />
              <Action.CopyToClipboard title="Copy Website URL" content={entry.url} />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState title="No walks yet" subtitle="Go for a walk to discover a site" />
    </Widget.List>
  );
}
