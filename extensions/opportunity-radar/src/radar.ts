import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo } from "react";
import { api, readChecks, SignInRequired } from "./account";
import { type Feed, matches } from "./matching";
import { ageOf, type Story } from "./stories";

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
const key = "public-v7";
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
  let data: { at: number; posts: Story[] };
  try {
    data = JSON.parse(value);
    if (!Array.isArray(data?.posts)) return;
  } catch {
    return;
  }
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
        at: posts.length === data.posts.length ? data.at : 0,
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

async function loadPublic() {
  const previous = cached();
  if (previous && Date.now() - previous.at < 300000) return previous.posts;
  const response = await fetch(api + "/v1/raycast/public", {
    redirect: "error",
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
  // Keep each channel in server order while alternating channels in the combined list.
  const posts = channels
    .flatMap(({ matches, partial, stale, checked }) =>
      matches.map((m, index) => ({
        index,
        post: story({
          ...m,
          partial,
          stale,
          sourceChecked: m.sourceChecked ?? Date.parse(checked),
        }),
      })),
    )
    .sort((a, b) => a.index - b.index)
    .map(({ post }) => post);
  cache.set(key, JSON.stringify({ at: Date.now(), posts }));
  return posts;
}

// Several commands can share one in-flight OAuth refresh. Private results stay in memory.
let syncing: Promise<Snapshot | undefined> | undefined;
function sync() {
  syncing ??= (readChecks() as Promise<Snapshot | undefined>).finally(() => {
    syncing = undefined;
  });
  return syncing;
}

// Commands and widgets render errors inline, without a toast on every poll.
const inlineErrors = { onError: () => undefined };

export function useRadar() {
  const publicData = usePromise(loadPublic, [], inlineErrors);
  const personal = usePromise(sync, [], inlineErrors);
  const { revalidate: reloadPublic } = publicData;
  const { revalidate: reloadPersonal } = personal;
  useEffect(() => {
    const timer = setInterval(() => {
      void reloadPublic();
      void reloadPersonal();
    }, 60000);
    return () => clearInterval(timer);
  }, [reloadPublic, reloadPersonal]);
  function refresh() {
    void reloadPublic();
    void reloadPersonal();
  }

  const offline = !!publicData.error;
  const channelPosts =
    offline || !publicData.data ? (cached()?.posts ?? []) : publicData.data;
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
  const syncError = !!personal.error;
  const snapshot = syncError ? undefined : personal.data;
  // Raycast saves a widget as soon as loading ends, even with a cached snapshot.
  const loading = publicData.isLoading || personal.isLoading;
  const checks = snapshot?.feeds ?? [];
  const combined = [...checks.flatMap((c) => c.matches.map(story)), ...posts];
  const pool = [...new Map(combined.map((s) => [s.id, s])).values()];
  const label = offline ? (posts.length ? "Cached" : "Offline") : "Public";
  function forFeed(feed: Feed) {
    const check = checks.find((c) => c.id === feed.id);
    return check ? check.matches.map(story) : matches(feed, posts);
  }
  return {
    refresh,
    posts,
    channelPosts,
    checks,
    balance: snapshot?.balance,
    pool,
    label,
    loading,
    syncError,
    needsSignIn: personal.error instanceof SignInRequired,
    forFeed,
  };
}
