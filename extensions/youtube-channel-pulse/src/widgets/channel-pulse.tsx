import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LocalStorage,
  Widget,
  getPreferenceValues,
  openCommandPreferences,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { compact, errorMessage, signed } from "../lib/util";

type Prefs = { apiKey: string; channel: string; subscriberGoal?: string };

type Snapshot = { t: number; subs: number; views: number; videos: number };

type ChannelData = { id: string; title: string; handle?: string; history: Snapshot[]; hiddenSubs: boolean };

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const KEEP_DAYS = 90;
const CHART_DAYS = 30;

async function fetchChannel(apiKey: string, channel: string) {
  const params = new URLSearchParams({ part: "statistics,snippet", key: apiKey });
  const c = channel.trim();
  if (c.startsWith("@")) params.set("forHandle", c);
  else params.set("id", c);

  const res = await fetch(`https://www.googleapis.com/youtube/v3/channels?${params}`);
  const body = (await res.json()) as {
    error?: { message: string };
    items?: Array<{
      id: string;
      snippet: { title: string; customUrl?: string };
      statistics: { subscriberCount?: string; viewCount: string; videoCount: string; hiddenSubscriberCount: boolean };
    }>;
  };
  if (!res.ok) throw new Error(body.error?.message ?? `YouTube API returned ${res.status}`);
  const item = body.items?.[0];
  if (!item) throw new Error(`No channel found for "${c}"`);
  return item;
}

async function loadChannel(apiKey: string, channel: string): Promise<ChannelData> {
  const item = await fetchChannel(apiKey, channel);
  const key = `snapshots:${item.id}`;
  const stored: Snapshot[] = JSON.parse((await LocalStorage.getItem<string>(key)) ?? "[]");

  const now = Date.now();
  const snap: Snapshot = {
    t: now,
    subs: Number(item.statistics.subscriberCount ?? 0),
    views: Number(item.statistics.viewCount),
    videos: Number(item.statistics.videoCount),
  };
  // Keep at most one snapshot per hour so frequent refreshes don't bloat storage.
  const last = stored[stored.length - 1];
  const history = (last && now - last.t < HOUR ? [...stored.slice(0, -1), snap] : [...stored, snap]).filter(
    (s) => now - s.t <= KEEP_DAYS * DAY,
  );
  await LocalStorage.setItem(key, JSON.stringify(history));

  return {
    id: item.id,
    title: item.snippet.title,
    handle: item.snippet.customUrl,
    history,
    hiddenSubs: item.statistics.hiddenSubscriberCount,
  };
}

function change(history: Snapshot[], pick: (s: Snapshot) => number, windowMs: number): number | undefined {
  if (history.length < 2) return undefined;
  const latest = history[history.length - 1];
  const base = [...history].reverse().find((s) => latest.t - s.t >= windowMs) ?? history[0];
  return pick(latest) - pick(base);
}

function deltaAccessory(delta: number | undefined, label: string): Widget.Accessory {
  if (delta === undefined) return { text: "collecting", tooltip: "History builds up with each hourly refresh" };
  const color = delta > 0 ? Color.Green : delta < 0 ? Color.Red : Color.SecondaryText;
  return { text: { value: signed(delta), color }, tooltip: `Change over the last ${label}` };
}

export default function ChannelPulse() {
  const prefs = getPreferenceValues<Prefs>();
  const goal = Number(prefs.subscriberGoal) || undefined;
  const { data, isLoading, error, revalidate } = useCachedPromise(loadChannel, [prefs.apiKey, prefs.channel]);

  const now = Date.now();
  const history = (data?.history ?? []).filter((s) => now - s.t <= CHART_DAYS * DAY);
  const latest = history[history.length - 1];
  const studioUrl = data ? `https://studio.youtube.com/channel/${data.id}/analytics` : "https://studio.youtube.com";
  const channelUrl = data?.handle
    ? `https://www.youtube.com/${data.handle}`
    : `https://www.youtube.com/channel/${data?.id ?? ""}`;

  const actions = (
    <ActionPanel>
      <Action.OpenInBrowser title="Open YouTube Studio" url={studioUrl} />
      <Action.OpenInBrowser title="Open Channel" url={channelUrl} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      <Action title="Configure Channel" icon={Icon.Gear} onAction={openCommandPreferences} />
    </ActionPanel>
  );

  return (
    <Widget.Charts isLoading={isLoading} actions={actions}>
      <Widget.EmptyState
        title={error ? "Couldn't reach YouTube" : "No data yet"}
        subtitle={error ? errorMessage(error) : "Waiting for the first refresh"}
      />
      {latest && !error ? (
        <>
          {data?.hiddenSubs ? null : (
            <Widget.Charts.Item
              id="subs"
              title={`Subscribers · ${compact(latest.subs)}`}
              color={Color.Red}
              points={history.map((s) => ({ time: s.t, value: s.subs }))}
              start={now - CHART_DAYS * DAY}
              end={now}
              referenceLine={goal}
              accessories={[
                deltaAccessory(
                  change(history, (s) => s.subs, DAY),
                  "24 hours",
                ),
              ]}
              actions={actions}
            />
          )}
          <Widget.Charts.Item
            id="views"
            title={`Views · ${compact(latest.views)}`}
            color={Color.Blue}
            points={history.map((s) => ({ time: s.t, value: s.views }))}
            start={now - CHART_DAYS * DAY}
            end={now}
            accessories={[
              deltaAccessory(
                change(history, (s) => s.views, DAY),
                "24 hours",
              ),
            ]}
            actions={actions}
          />
        </>
      ) : null}
    </Widget.Charts>
  );
}
