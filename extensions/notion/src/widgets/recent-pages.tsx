import { Client, isNotionClientError, APIErrorCode } from "@notionhq/client";
import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  LaunchType,
  launchCommand,
  LocalStorage,
  open,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";

import { getPageIcon, Page } from "../utils/notion";
import { pageMapper } from "../utils/notion/global";
import { getStoredNotionClient, notionService } from "../utils/notion/oauth";
import { isNotionApp, openPageUrl, urlForPreferredMethod } from "../utils/openPage";

const MAX_ITEMS = 12;
const MAX_RECENT_STORED = 20;
const LOAD_TIMEOUT_MS = 20_000;

type StoredEntry = { id: string; type?: Page["object"]; last_visited_time?: number; pinned_time?: number };

type WidgetPage = Page & { pinned: boolean };

type LoadResult =
  | { status: "signed-out" }
  | { status: "unauthorized" }
  | { status: "error"; message?: string }
  | { status: "ok"; pages: WidgetPage[] };

type Deadline = {
  remainingMs: () => number;
  promise: Promise<never>;
  clear: () => void;
};

function createDeadline(timeoutMs: number): Deadline {
  const endsAt = Date.now() + timeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Widget refresh timed out")), timeoutMs);
  });
  // Avoid unhandled rejections if the deadline fires after callers have already settled.
  promise.catch(() => {});

  return {
    remainingMs: () => endsAt - Date.now(),
    promise,
    clear: () => {
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}

function withDeadline<T>(start: () => Promise<T>, deadline: Deadline): Promise<T> {
  // Take a function so no request starts once the deadline has passed.
  if (deadline.remainingMs() <= 0) {
    return Promise.reject(new Error("Widget refresh timed out"));
  }
  const work = start();
  work.catch(() => {});
  return Promise.race([work, deadline.promise]);
}

function parseEntries(value: unknown): StoredEntry[] {
  if (typeof value !== "string" || !value) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry): StoredEntry | undefined => {
        // Older versions stored full page objects under RECENTLY_OPENED_PAGES.
        if (typeof entry === "string") return { id: entry };
        if (entry && typeof entry === "object" && typeof entry.id === "string") return entry as StoredEntry;
        return undefined;
      })
      .filter((entry): entry is StoredEntry => entry !== undefined);
  } catch {
    return [];
  }
}

async function readEntries() {
  const [pinnedRaw, recentRaw, legacyRecentRaw] = await Promise.all([
    LocalStorage.getItem("PINNED_PAGES"),
    LocalStorage.getItem("RECENT_PAGES"),
    LocalStorage.getItem("RECENTLY_OPENED_PAGES"),
  ]);

  // Reverse before stable descending sort so equal timestamps keep newest-stored entries first.
  const pinned = parseEntries(pinnedRaw)
    .reverse()
    .sort((a, b) => (b.pinned_time ?? 0) - (a.pinned_time ?? 0));
  // RECENT_PAGES is stored oldest-first; legacy RECENTLY_OPENED_PAGES was stored newest-first without visit times.
  const recent = recentRaw
    ? parseEntries(recentRaw)
        .reverse()
        .sort((a, b) => (b.last_visited_time ?? 0) - (a.last_visited_time ?? 0))
    : parseEntries(legacyRecentRaw);

  const seen = new Set<string>();
  // Keep every stored entry: missing or trashed pages are dropped after fetching, so later entries can fill the card.
  return [
    ...pinned.map((entry) => ({ ...entry, pinned: true })),
    ...recent.map((entry) => ({ ...entry, pinned: false })),
  ].filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });
}

// Legacy RECENTLY_OPENED_PAGES entries are full page objects with `object` but no `type`.
// Convert them the way Search Notion does, so it doesn't treat migrated pages as databases.
function migrateLegacyEntry(entry: StoredEntry): StoredEntry {
  if (entry.type) return entry;
  const { object } = entry as StoredEntry & { object?: Page["object"] };
  return { id: entry.id, type: object, last_visited_time: entry.last_visited_time ?? Date.now() };
}

export async function recordRecentPage(page: Page): Promise<void> {
  const recentRaw = await LocalStorage.getItem("RECENT_PAGES");
  const legacyRaw = recentRaw ? undefined : await LocalStorage.getItem("RECENTLY_OPENED_PAGES");
  const existing = (
    recentRaw ? parseEntries(recentRaw) : parseEntries(legacyRaw).reverse().map(migrateLegacyEntry)
  ).filter((entry) => entry.id !== page.id);
  const updated: StoredEntry[] = [...existing, { id: page.id, type: page.object, last_visited_time: Date.now() }].slice(
    -MAX_RECENT_STORED,
  );

  await LocalStorage.setItem("RECENT_PAGES", JSON.stringify(updated));
}

export function selectWidgetPages(
  entries: { pinned: boolean }[],
  resolved: (Page | undefined)[],
  limit = MAX_ITEMS,
): WidgetPage[] {
  const seen = new Set<string>();
  const pages: WidgetPage[] = [];

  resolved.forEach((page, index) => {
    // A database can be stored under both its legacy database ID and its data source ID,
    // which resolve to the same page. Keep the first occurrence so item IDs stay unique.
    if (!page || seen.has(page.id)) return;
    seen.add(page.id);
    pages.push({ ...page, pinned: entries[index].pinned });
  });

  return pages.slice(0, limit);
}

function isUnauthorized(error: unknown) {
  return isNotionClientError(error) && error.code === APIErrorCode.Unauthorized;
}

function isMissing(error: unknown) {
  return isNotionClientError(error) && error.code === APIErrorCode.ObjectNotFound;
}

function isDeleted(item: unknown): boolean {
  if (!item || typeof item !== "object") return false;
  const record = item as { archived?: boolean; in_trash?: boolean };
  return record.archived === true || record.in_trash === true;
}

async function retrieveEntry(notion: Client, entry: StoredEntry, deadline: Deadline): Promise<Page | undefined> {
  if (entry.type !== "database") {
    try {
      const page = await withDeadline(() => notion.pages.retrieve({ page_id: entry.id }), deadline);
      return isDeleted(page) ? undefined : pageMapper(page);
    } catch (error) {
      // Only fall through or skip on object_not_found; let network/timeout/server/auth errors surface.
      if (!isMissing(error)) throw error;
      if (entry.type === "page") return undefined;
    }
  }

  try {
    const dataSource = await withDeadline(() => notion.dataSources.retrieve({ data_source_id: entry.id }), deadline);
    return isDeleted(dataSource) ? undefined : pageMapper(dataSource);
  } catch (error) {
    // Only fall through to legacy database lookup on object_not_found, never after a timeout or server error.
    if (!isMissing(error)) throw error;
  }

  try {
    const database = await withDeadline(() => notion.databases.retrieve({ database_id: entry.id }), deadline);
    if (isDeleted(database)) return undefined;
    const dataSourceId = "data_sources" in database ? database.data_sources[0]?.id : undefined;
    if (dataSourceId && dataSourceId !== entry.id) {
      const dataSource = await withDeadline(
        () => notion.dataSources.retrieve({ data_source_id: dataSourceId }),
        deadline,
      );
      return isDeleted(dataSource) ? undefined : pageMapper(dataSource);
    }
    return pageMapper(database);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

export async function loadPages(timeoutMs = LOAD_TIMEOUT_MS): Promise<LoadResult> {
  const deadline = createDeadline(timeoutMs);
  try {
    const notion = await getStoredNotionClient();
    if (!notion) return { status: "signed-out" };

    const entries = await readEntries();
    const results = await Promise.allSettled(entries.map((entry) => retrieveEntry(notion, entry, deadline)));

    const unauthorized = results.find((result) => result.status === "rejected" && isUnauthorized(result.reason));
    if (unauthorized) return { status: "unauthorized" };

    const failure = results.find((result) => result.status === "rejected");
    const pages = selectWidgetPages(
      entries,
      results.map((result) => (result.status === "fulfilled" ? result.value : undefined)),
    );

    if (pages.length === 0 && failure && failure.status === "rejected") {
      return { status: "error", message: failure.reason instanceof Error ? failure.reason.message : undefined };
    }

    return { status: "ok", pages };
  } catch (error) {
    if (isUnauthorized(error)) return { status: "unauthorized" };
    return { status: "error", message: error instanceof Error ? error.message : undefined };
  } finally {
    deadline.clear();
  }
}

export async function openInNotion(page: Page) {
  if (!page.url) return;
  const open_in = getPreferenceValues<Preferences>().open_in;
  const url = urlForPreferredMethod(page.url, open_in);
  try {
    await openPageUrl(url, open_in);
  } catch {
    // Fallback: let the OS pick the handler.
    await open(url);
  }
  await recordRecentPage(page);
}

function openSearchNotion() {
  return launchCommand({ name: "search-page", type: LaunchType.UserInitiated });
}

export default function RecentPagesWidget() {
  const { data, isLoading, revalidate } = usePromise(loadPages, [], {
    // Widgets can't show a toast on their own, so the card shows the error instead.
    onError: () => {},
  });

  // Raycast keeps the widget running while its card is visible, so refresh it while it's on screen.
  useEffect(() => {
    const timer = setInterval(revalidate, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const status = data?.status;
  const pages = data?.status === "ok" ? data.pages : [];
  const usesSecret = !!notionService.personalAccessToken;
  const open_in = getPreferenceValues<Preferences>().open_in;

  async function signIn() {
    await notionService.authorize();
    await revalidate();
  }

  async function handleOpenInNotion(page: Page) {
    await openInNotion(page);
    await revalidate();
  }

  function handleOpenInBrowser(page: Page) {
    void recordRecentPage(page)
      .then(() => revalidate())
      .catch(() => {});
  }

  const searchAction = <Action title="Open Search Notion" icon={Icon.MagnifyingGlass} onAction={openSearchNotion} />;
  const refreshAction = <Action title="Refresh Pages" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  let primaryAction = searchAction;
  let emptyState = (
    <Widget.EmptyState title="No pages yet" subtitle="Pages you open or pin in Search Notion appear here" />
  );

  if (status === "signed-out") {
    primaryAction = <Action title="Sign in to Notion" icon={Icon.Person} onAction={signIn} />;
    emptyState = <Widget.EmptyState title="Signed out" subtitle="Press Enter to sign in to Notion" />;
  } else if (status === "unauthorized") {
    primaryAction = usesSecret ? (
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    ) : (
      <Action
        title="Manage Notion Connection"
        icon={Icon.Gear}
        onAction={() => launchCommand({ name: "manage-connection", type: LaunchType.UserInitiated })}
      />
    );
    emptyState = (
      <Widget.EmptyState title="Notion access is no longer valid" subtitle="Reconnect your Notion account" />
    );
  } else if (status === "error") {
    primaryAction = <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />;
    emptyState = <Widget.EmptyState title="Couldn't load pages" subtitle="Press Enter to retry" />;
  }

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {primaryAction}
          {primaryAction !== searchAction && searchAction}
          {refreshAction}
        </ActionPanel>
      }
    >
      {emptyState}
      {pages.map((page) => {
        const title = page.title || "Untitled";
        return (
          <Widget.List.Item
            key={page.id}
            id={page.id}
            title={title}
            icon={{ value: getPageIcon(page), tooltip: page.pinned ? "Pinned" : "Recent" }}
            accessories={page.pinned ? [{ icon: Icon.Pin, tooltip: "Pinned" }] : undefined}
            actions={
              <ActionPanel>
                <Action title="Open in Notion" icon="notion-logo.png" onAction={() => handleOpenInNotion(page)} />
                {page.url && isNotionApp(open_in) && (
                  <Action.OpenInBrowser
                    title="Open in Browser"
                    url={page.url}
                    onOpen={() => handleOpenInBrowser(page)}
                  />
                )}
                {page.url && <Action.CopyToClipboard title="Copy Link" content={page.url} />}
                {searchAction}
                {refreshAction}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
