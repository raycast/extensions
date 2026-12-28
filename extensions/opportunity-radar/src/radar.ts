import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import {
  api,
  hasSession,
  readChecks,
  signedInAccount,
  SignInRequired,
} from "./account";
import { type Feed } from "./matching";
import { ageOf, type Story } from "./stories";

type Match = Pick<
  Story,
  "id" | "channel" | "title" | "headline" | "source" | "summary" | "topics"
> &
  Partial<Story> & { url: string; published: string };
export type Check = {
  suggestedDescription?: string;
  revision: number;
  cron?: string;
  timezone?: string;
  dailyCap?: string;
  running?: boolean;
  summary?: Partial<Record<Story["source"], number>>;
  limitReached?: boolean;
  id: string;
  status: "stopped" | "active" | "paused" | "error";
  warning?: "low" | "paused";
  filters: Omit<Feed, "id">;
  matches: Match[];
  hour: number;
  cap: string;
  next?: string;
  cost?: string;
  checked?: string;
};
export type Snapshot = {
  canManage: boolean;
  enabled: boolean;
  owner: string;
  balance: string;
  feeds: Check[];
};

// A new immediate search is due before the worker claims it on the next tick.
export function searching(check?: Check) {
  return (
    !!check &&
    (check.running ||
      (check.status === "active" &&
        !!check.next &&
        Date.parse(check.next) <= Date.now()))
  );
}

export function trackStatus(check: Check) {
  if (searching(check)) return "Searching…";
  if (check.status === "stopped") return "Stopped";
  if (check.status === "paused") return "Paused · Add funds";
  if (check.limitReached) return "Spending limit reached";
  if (check.status === "error") return "Update failed";
  if (!check.checked && check.next)
    return "First search " + new Date(check.next).toLocaleString();
  const n = check.matches.length;
  return n + (n === 1 ? " match" : " matches");
}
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

// Share one in-memory snapshot and one polling loop across all screens in a command.
// Other commands and the widget receive only a change signal, never private data.
type Personal = { data?: Snapshot; error?: unknown };
type TrackSync = { settled?: Personal; pending: boolean };
const changes = new Cache({ namespace: "opportunity-track-changes" });
const listeners = new Set<(value: TrackSync) => void>();
let generation = 0;
let request: Promise<void> | undefined;
let current: Personal | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let unsubscribe: (() => void) | undefined;
let sessionTimer: ReturnType<typeof setInterval> | undefined;
let searchingSince = 0;
let lastChange: string | undefined;

function pollTracks() {
  if (request) return request;
  const version = generation;
  clearTimeout(timer);
  // Keep the last response visible while Raycast waits for the new one.
  if (current) {
    for (const listener of listeners)
      listener({ settled: current, pending: true });
  }
  request = (async () => {
    let next: Personal;
    try {
      next = { data: await readChecks() };
    } catch (error) {
      next = { error };
    }
    if (version !== generation) return;
    request = undefined;
    if (!listeners.size) return;
    current = next;
    for (const listener of listeners)
      listener({ settled: next, pending: false });
    if (next.data?.feeds.some(searching)) searchingSince ||= Date.now();
    else searchingSince = 0;
    const fast = searchingSince && Date.now() - searchingSince < 300000;
    timer = setTimeout(pollTracks, fast ? 3000 : 15000);
  })();
  return request;
}

function invalidate() {
  generation++;
  request = undefined;
  return pollTracks();
}
export function tracksChanged() {
  lastChange = String(Date.now());
  try {
    changes.set("updated", lastChange);
  } catch {
    // Other commands will catch up on the next poll. The server write succeeded.
  }
  return invalidate();
}

function useTracks() {
  const [sync, setSync] = useState<TrackSync>({
    settled: current,
    pending: true,
  });
  useEffect(() => {
    listeners.add(setSync);
    if (current) setSync({ settled: current, pending: !!request });
    if (listeners.size === 1) {
      unsubscribe = changes.subscribe((_, value) => {
        if (value !== lastChange) void invalidate();
      });
      // Native Logout bypasses our actions. Check local credentials while the
      // widget is visible without increasing the rate of feed requests.
      sessionTimer = setInterval(() => {
        const previous = current;
        if (!previous?.data) return;
        void hasSession()
          .then((active) => {
            if (!active && current === previous) void invalidate();
          })
          .catch(() => undefined);
      }, 2000);
    }
    void pollTracks();
    return () => {
      listeners.delete(setSync);
      if (listeners.size) return;
      clearTimeout(timer);
      clearInterval(sessionTimer);
      unsubscribe?.();
      generation++;
      request = undefined;
      current = undefined;
      searchingSince = 0;
    };
  }, []);
  return sync;
}

export function useAccountEmail(owner?: string) {
  const { data } = usePromise(signedInAccount, [owner], {
    onError: () => undefined,
  });
  return owner && data?.id === owner ? data.email : undefined;
}

export function useRadar() {
  const publicData = usePromise(loadPublic, [], { onError: () => undefined });
  const { settled: personal, pending } = useTracks();
  const { revalidate: reloadPublic } = publicData;
  useEffect(() => {
    const timer = setInterval(() => void reloadPublic(), 60000);
    return () => clearInterval(timer);
  }, [reloadPublic]);
  async function refresh() {
    await Promise.all([reloadPublic(), pollTracks()]);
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
  const syncError = !!personal?.error;
  const snapshot = personal?.data;
  // Raycast saves a widget as soon as loading ends, even with a cached snapshot.
  const loading = publicData.isLoading || pending;
  const checks = snapshot?.feeds ?? [];
  const combined = [...checks.flatMap((c) => c.matches.map(story)), ...posts];
  const pool = [...new Map(combined.map((s) => [s.id, s])).values()];
  const label = offline ? (posts.length ? "Cached" : "Offline") : "Public";
  function forFeed(feed: Feed) {
    const check = checks.find((c) => c.id === feed.id);
    return check ? check.matches.map(story) : [];
  }
  return {
    refresh,
    posts,
    channelPosts,
    checks,
    // A signed-out account has no available tracks. Preserve unresolved
    // columns only during a transient sync failure so the user can retry.
    trackIds:
      syncError && !(personal?.error instanceof SignInRequired)
        ? undefined
        : checks.map((c) => c.id),
    owner: snapshot?.owner,
    canManage: !!snapshot?.canManage,
    enabled: !!snapshot?.enabled,
    syncing: !personal,
    refreshingTracks: pending,
    balance: snapshot?.balance,
    pool,
    label,
    loading,
    syncError,
    needsSignIn: personal?.error instanceof SignInRequired,
    forFeed,
  };
}
