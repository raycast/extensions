import { Cache } from "@raycast/api";
import { isDeepStrictEqual } from "node:util";
import { useEffect, useMemo, useState } from "react";
import { api, readChecks } from "./account";
import { type Feed, matches } from "./matching";
import { ageOf, type Story } from "./stories";
import { loadTrending, repositoryBoard } from "./trending";

type Match = Pick<
  Story,
  "id" | "channel" | "title" | "headline" | "source" | "summary" | "topics"
> &
  Partial<Story> & { url: string; published: string };
type Check = {
  id: string;
  status: "stopped" | "active" | "paused" | "error";
  warning?: "low" | "paused";
  filters: Omit<Feed, "id">;
  matches: Match[];
  cap: string;
  next?: string;
  cost?: string;
  checked?: string;
};
type Snapshot = { balance: string; feeds: Check[] };
const cache = new Cache({ namespace: "opportunity-public" });
const key = "daily-v6";
const pacificDay = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
});

// Shared boilerplate in issue titles is not a reason to recommend a post.
const genericTopics = new Set([
  "ability",
  "add",
  "allow",
  "better",
  "different",
  "enable",
  "feat",
  "multiple",
  "please",
  "same",
  "support",
  "useful",
  "you",
]);

function issueTitle(text: string) {
  return (
    text.replace(
      /^(?:\[(?:feature(?: request)?|feat)\]|(?:feature(?: request)?|feat):)\s*/i,
      "",
    ) || text
  );
}
function cached(): { at: number; posts: Story[] } | undefined {
  const value = cache.get(key);
  if (!value) return;
  const data = JSON.parse(value) as { at: number; posts: Story[] };
  const today = pacificDay.format(Date.now());
  const posts = data.posts.filter(
    (s) =>
      s.sourceChecked &&
      (s.channel !== "launches" ||
        pacificDay.format(s.sourceChecked) === today) &&
      Date.now() - s.sourceChecked < 86400000 &&
      (!(
        s.channel === "pain" ||
        s.channel === "switching" ||
        s.channel === "requests"
      ) ||
        Date.now() - Date.parse(s.published ?? "") < 7 * 86400000),
  );
  return posts.length || !data.posts.length
    ? {
        at: data.at,
        posts: posts.map((s) => ({ ...s, age: ageOf(s.published) })),
      }
    : undefined;
}

function story(item: Match): Story {
  const topics = [...new Set(item.topics)].filter(
    (topic) => !genericTopics.has(topic.toLowerCase()),
  );
  const issue = item.channel === "requests";
  return {
    ...item,
    title: issue ? issueTitle(item.title) : item.title,
    headline: issue ? issueTitle(item.headline) : item.headline,
    byline: item.byline || item.source,
    age: ageOf(item.published),
    activity:
      [
        item.debut && item.channel === "repos" ? "New to the chart" : undefined,
        item.change && item.change > 0
          ? "↑ " + item.change + " places"
          : undefined,
        item.activity || (!item.rank ? item.published : undefined),
      ]
        .filter(Boolean)
        .join(" · ") ||
      item.section ||
      "Original post",
    topics,
    insight: topics.join(" · "),
  };
}

async function loadChannels() {
  const response = await fetch(api + "/v1/raycast/public", {
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw Error("No public data");
  const { channels } = (await response.json()) as {
    channels: {
      shared: Story["channel"];
      matches: Match[];
      stale: boolean;
      partial: boolean;
      checked: string;
    }[];
  };
  return new Map(
    channels.map(({ shared, matches, partial, stale, checked }) => [
      shared,
      matches.map((m) =>
        story({
          ...m,
          ...(shared === "repos"
            ? { rank: undefined, debut: undefined, change: undefined }
            : {}),
          partial,
          stale,
          sourceChecked: m.sourceChecked ?? Date.parse(checked),
        }),
      ),
    ]),
  );
}

async function loadPublic() {
  const previous = cached();
  if (previous && Date.now() - previous.at < 300000) return previous.posts;
  const [channels, daily] = await Promise.all([
    loadChannels().catch(() => undefined),
    loadTrending().catch(() => undefined),
  ]);
  if (!channels && !daily) throw Error("No public data");
  const old = previous?.posts ?? [];
  const groups = channels ?? new Map<Story["channel"], Story[]>();
  if (!channels) {
    for (const post of old) {
      if (!groups.has(post.channel)) groups.set(post.channel, []);
      groups.get(post.channel)!.push({ ...post, stale: true });
    }
  }
  groups.set("repos", repositoryBoard(daily, old, groups.get("repos") ?? []));
  // Interleave channels so one source does not take over the first page.
  const all = [...groups.values()]
    .flatMap((rows) => rows.map((post, index) => ({ post, index })))
    .sort((a, b) => a.index - b.index);
  const posts = all.map(({ post }) => post);
  cache.set(key, JSON.stringify({ at: Date.now(), posts }));
  return posts;
}

let syncing: Promise<unknown> | undefined;
function sync() {
  if (!syncing)
    syncing = readChecks().finally(() => {
      syncing = undefined;
    });
  return syncing;
}

// Both the cache and the API return new objects on every poll.
function updateIfChanged<T>(next: T) {
  return (current: T) => (isDeepStrictEqual(current, next) ? current : next);
}

export function useRadar() {
  const [channelPosts, setPosts] = useState(() => cached()?.posts ?? []);
  // A request for a replacement can also describe an unmet need. Preserve
  // both memberships and collapse duplicate links only in combined views.
  const posts = useMemo(() => {
    const seen = new Set<string>();
    return channelPosts.filter((post) => {
      if (seen.has(post.id)) return false;
      seen.add(post.id);
      return true;
    });
  }, [channelPosts]);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [offline, setOffline] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    async function refresh() {
      await Promise.all([
        loadPublic().then(
          (data) => {
            if (live) {
              setPosts(updateIfChanged(data));
              setOffline(false);
            }
          },
          () => {
            if (live) {
              setOffline(true);
              setPosts(updateIfChanged(cached()?.posts ?? []));
            }
          },
        ),
        sync().then(
          (data) => {
            if (live) {
              setSnapshot(updateIfChanged(data as Snapshot | undefined));
              setSyncError(false);
            }
          },
          () => {
            if (live) {
              setSnapshot(undefined);
              setSyncError(true);
            }
          },
        ),
      ]);
      if (live) setLoading(false);
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [revision]);
  const checks = snapshot?.feeds ?? [];
  const combined = [...checks.flatMap((c) => c.matches.map(story)), ...posts];
  const pool = [...new Map(combined.map((s) => [s.id, s])).values()];
  const label = offline ? (posts.length ? "Cached" : "Offline") : "Public";
  function forFeed(feed: Feed) {
    const check = checks.find((c) => c.id === feed.id);
    return check ? check.matches.map(story) : matches(feed, posts);
  }
  return {
    refresh: () => setRevision((i) => i + 1),
    posts,
    channelPosts,
    checks,
    balance: snapshot?.balance,
    pool,
    label,
    loading,
    syncError,
    forFeed,
  };
}
