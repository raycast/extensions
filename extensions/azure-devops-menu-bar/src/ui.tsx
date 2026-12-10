import {
  Action,
  ActionPanel,
  Cache,
  environment,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { actionStates, activePipeline, type PipelineRow } from "./azure/pipelines.ts";
import { needsReview, normalizeId, type Review, type ReviewVisibility } from "./azure/reviews.ts";
import { configure, digest, UserError } from "./config.ts";
import { demoSnapshot } from "./demo.ts";
import { acknowledgeNewReviews, expireNewReviews, readCachedSnapshot, refresh, type Result } from "./monitor.ts";
import { notify } from "./refresh-feedback.ts";

function readMonitorSnapshot(): Result {
  if (environment.isDevelopment && demoSnapshot) return { snapshot: demoSnapshot };
  try {
    return readCachedSnapshot(environment.supportPath, getPreferenceValues<Preferences>());
  } catch {
    return { problem: "Could not load Extension Preferences." };
  }
}

export function useMonitor(mode: "view" | "menu" | "background" = "view") {
  const [result, setResult] = useState<Result>(() => (mode === "view" ? {} : readMonitorSnapshot()));
  const active = useRef(false);
  const automatic = useRef(true);
  const openedReviews = useRef(new Set<string>());
  const visibleResult = useCallback((next: Result): Result => {
    if (!next.snapshot) return next;
    const snapshot = openedReviews.current.size
      ? {
          ...next.snapshot,
          newReviewKeys: next.snapshot.newReviewKeys?.filter((key) => !openedReviews.current.has(key)),
        }
      : next.snapshot;
    return { ...next, snapshot: expireNewReviews(snapshot) };
  }, []);
  useEffect(() => {
    if (mode === "background") return;
    const deadlines = Object.values(result.snapshot?.newReviewExpires ?? {});
    if (!deadlines.length) return;
    const timer = setTimeout(
      () => setResult((current) => visibleResult(current)),
      Math.max(0, Math.min(...deadlines) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [result.snapshot, mode, visibleResult]);
  const { isLoading: loading, revalidate } = usePromise(
    async (currentMode: typeof mode): Promise<Result> => {
      const started = Date.now();
      active.current = true;
      const scheduled = automatic.current && currentMode === "background";
      automatic.current = false;
      try {
        if (environment.isDevelopment && demoSnapshot) {
          return { snapshot: demoSnapshot };
        }
        if (currentMode === "menu") {
          const observed = await acknowledgeNewReviews(environment.supportPath, getPreferenceValues<Preferences>());
          if (observed.problem) return observed;
          if (observed.snapshot) setResult(visibleResult(observed));
        }
        const next = await refresh(environment.supportPath, getPreferenceValues<Preferences>(), scheduled, {
          onCached: (snapshot) => setResult(visibleResult({ snapshot })),
          reuseOverlappingRefresh: currentMode !== "view",
          reuseOverlappingRefreshSince: currentMode === "menu" ? started : undefined,
          observeNewReviews: currentMode === "menu",
        });
        if (next.events?.length) {
          try {
            await notify(next.events, currentMode);
          } catch {
            return { ...next, problem: "This Raycast session could not display the event notification." };
          }
        }
        return next;
      } catch {
        return { problem: "Could not load Extension Preferences or finish the refresh." };
      } finally {
        active.current = false;
      }
    },
    [mode],
    { onData: (next) => setResult(visibleResult(next)) },
  );
  const run = useCallback(() => {
    if (!active.current) return revalidate();
  }, [revalidate]);
  async function markReviewOpened(key: string) {
    openedReviews.current.add(key);
    setResult((current) => visibleResult(current));
    if (environment.isDevelopment && demoSnapshot) return;
    try {
      const saved = await acknowledgeNewReviews(environment.supportPath, getPreferenceValues<Preferences>(), key);
      if (saved.problem) throw new Error(saved.problem);
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Save NEW Badge" });
    }
  }
  async function openReview(review: Pick<Review, "key" | "url">) {
    try {
      await open(review.url);
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Open Pull Request" });
      return;
    }
    await markReviewOpened(review.key);
  }
  return { ...result, loading, run, openReview, markReviewOpened };
}

export type Filters = Record<string, string>;
export type Facet = { key: string; title: string; values: string[] };
const displayCache = new Cache();
const reviewVisibilityFilters = [
  {
    key: "includeDrafts",
    label: "Draft Pull Requests",
    cacheKey: "include-draft-pull-requests",
    showWhenEnabled: true,
  },
  {
    key: "includeApproved",
    label: "Pull Requests I Approved",
    cacheKey: "include-approved-pull-requests-v2",
    showWhenEnabled: true,
  },
  {
    key: "hideFailedChecks",
    label: "Pull Requests with Failed Required Checks",
    cacheKey: "hide-failed-required-checks",
    showWhenEnabled: false,
  },
] as const;

export function useReviewVisibility(readiness?: string, clearReadiness?: () => void) {
  const [saved, setSaved] = useState<ReviewVisibility>(() =>
    Object.fromEntries(
      reviewVisibilityFilters.map(({ key, cacheKey }) => {
        const value = displayCache.get(cacheKey);
        return [key, value === undefined ? key === "includeApproved" : value === "true"];
      }),
    ),
  );
  const visibility = {
    ...saved,
    includeDrafts: readiness ? readiness === "Draft" : saved.includeDrafts,
  };
  const toggles = reviewVisibilityFilters.map(({ key, label, cacheKey, showWhenEnabled }) => ({
    key,
    title: `${Boolean(visibility[key]) === showWhenEnabled ? "Hide" : "Show"} ${label}`,
    onAction: () => {
      const next = !visibility[key];
      displayCache.set(cacheKey, String(next));
      setSaved((previous) => ({ ...previous, [key]: next }));
      if (key === "includeDrafts" && readiness) clearReadiness?.();
    },
  }));
  return { visibility, toggles };
}

export function usePipelineVisibility() {
  const key = "include-approved-pipelines";
  const [includeApproved, setIncludeApproved] = useState(() => displayCache.get(key) !== "false");
  return {
    includeApproved,
    toggle: {
      key,
      title: `${includeApproved ? "Hide" : "Show"} Pipelines I Approved`,
      onAction: () => {
        displayCache.set(key, String(!includeApproved));
        setIncludeApproved(!includeApproved);
      },
    },
  };
}

async function readFavorites(key: string) {
  const stored = await LocalStorage.getItem<string>(key);
  if (stored === undefined) {
    const repository = environment.isDevelopment && demoSnapshot?.reviews[0]?.repositoryId;
    return repository ? [normalizeId(repository)] : [];
  }
  const parsed = z.array(z.string().min(1)).safeParse(JSON.parse(stored));
  if (!parsed.success) throw new UserError("Saved favorite repositories could not be read.");
  return [...new Set(parsed.data.map(normalizeId))];
}

export function useFavoriteRepositories() {
  const queue = useRef(Promise.resolve());
  const [saving, setSaving] = useState(0);
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const config = configure(getPreferenceValues<Preferences>());
      const key = `favorite-repositories:${digest(JSON.stringify([config.platform, config.hosts.core.toLowerCase()]))}`;
      return { key, favorites: await readFavorites(key) };
    },
    [],
    { onError: () => {} },
  );
  function toggle(id: string) {
    setSaving((count) => count + 1);
    const save = async () => {
      try {
        if (!data) throw new UserError("Wait for favorite repositories to load, then try again.");
        const key = normalizeId(id);
        const favorites = await readFavorites(data.key);
        const next = favorites.includes(key) ? favorites.filter((favorite) => favorite !== key) : [...favorites, key];
        await LocalStorage.setItem(data.key, JSON.stringify(next));
        await revalidate();
      } catch (error) {
        await showFailureToast(error, { title: "Could Not Save Favorite Repository" });
      } finally {
        setSaving((count) => count - 1);
      }
    };
    queue.current = queue.current.then(save, save);
    return queue.current;
  }
  return {
    favorites: data?.favorites ?? [],
    loading: isLoading || saving > 0,
    ready: Boolean(data) && !error,
    problem: error ? "Could not load favorite repositories. Try reopening this view." : undefined,
    toggle,
    reload: revalidate,
  };
}

const allAges = ["Last 24 Hours", "Last 7 Days", "Last 30 Days", "Older Than 30 Days"];
export const ageFacet: Facet = { key: "age", title: "Age", values: allAges };
export const distinct = (items: (string | undefined)[]) =>
  [...new Set(items.filter((item): item is string => Boolean(item)))].sort((a, b) => a.localeCompare(b));

export function matchesAge(date: string | undefined, filter: string | undefined, now = Date.now()) {
  if (!filter) return true;
  const days = (now - Date.parse(date ?? "")) / 86_400_000;
  if (!Number.isFinite(days)) return false;
  if (filter === allAges[0]) return days <= 1;
  if (filter === allAges[1]) return days <= 7;
  if (filter === allAges[2]) return days <= 30;
  return days > 30;
}

export function matchesSearch(search: string, ...values: (string | undefined)[]) {
  const contents = values.filter(Boolean).join(" ").toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/u)
    .every((word) => contents.includes(word));
}

export function FilterList({
  filters,
  facets,
  selected,
  change,
}: {
  filters: Filters;
  facets: Facet[];
  selected: string;
  change: (key: string, value: string) => void;
}) {
  return (
    <List.Dropdown
      tooltip="Filter Results"
      value={selected}
      onChange={(encoded) => {
        const [key, value] = JSON.parse(encoded) as [string, string];
        change(key, value);
      }}
    >
      <List.Dropdown.Item title="All Results (Clear Filters)" value={JSON.stringify(["", ""])} />
      {facets.map((facet) => (
        <List.Dropdown.Section key={facet.key} title={facet.title}>
          <List.Dropdown.Item title={`Any ${facet.title}`} value={JSON.stringify([facet.key, ""])} />
          {distinct([...facet.values, filters[facet.key]]).map((value) => (
            <List.Dropdown.Item
              key={value}
              title={`${filters[facet.key] === value ? "✓ " : ""}${value}`}
              value={JSON.stringify([facet.key, value])}
            />
          ))}
        </List.Dropdown.Section>
      ))}
    </List.Dropdown>
  );
}

export function useFilters() {
  const [filters, setFilters] = useState<Filters>({});
  const [selected, setSelected] = useState(JSON.stringify(["", ""]));
  const change = useCallback((key: string, value: string) => {
    setFilters((previous) => (key ? { ...previous, [key]: value } : {}));
    setSelected(JSON.stringify([key, value]));
  }, []);
  return { filters, selected, change };
}

export function CoreActions({ run, project, reset }: { run: () => void; project?: string; reset?: () => void }) {
  return (
    <ActionPanel.Section>
      <Action
        title="Refresh Now"
        icon={Icon.ArrowClockwise}
        onAction={run}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {reset && <Action title="Clear Filters" icon={Icon.Filter} onAction={reset} />}
      {project && <Action.OpenInBrowser title="Open Project in Azure DevOps" url={project} />}
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );
}

export function statusIcon(row: PipelineRow) {
  if (actionStates.has(row.state)) return "🔔";
  if (row.approvedByMe) return "✅";
  if (activePipeline(row)) return "🕒";
  if (row.state === "Failed" || row.state === "Partially Succeeded") return Icon.ExclamationMark;
  if (row.state === "Succeeded") return Icon.CheckCircle;
  if (row.state === "Canceled") return Icon.XMarkCircle;
  return row.kind === "Pipeline" ? Icon.List : Icon.Clock;
}

export const branchName = (value?: string) => value?.replace(/^refs\/heads\//u, "") ?? "";

export function reviewLabel(pr: Review) {
  const assignments = pr.assignments
    .map(
      (a) =>
        `${a.kind === "direct" ? "Direct" : `Group${a.name ? `: ${a.name}` : ""}`} · ${a.required ? "Required" : "Optional"}`,
    )
    .join(" / ");
  return needsReview(pr) ? assignments : `Approved by You · ${assignments}`;
}
