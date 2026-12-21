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

type StoredEntry = { id: string; type?: Page["object"]; last_visited_time?: number; pinned_time?: number };

type WidgetPage = Page & { pinned: boolean };

type LoadResult =
  | { status: "signed-out" }
  | { status: "unauthorized" }
  | { status: "error"; message?: string }
  | { status: "ok"; pages: WidgetPage[] };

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

  const pinned = parseEntries(pinnedRaw).sort((a, b) => (b.pinned_time ?? 0) - (a.pinned_time ?? 0));
  const recent = (recentRaw ? parseEntries(recentRaw) : parseEntries(legacyRecentRaw)).sort(
    (a, b) => (b.last_visited_time ?? 0) - (a.last_visited_time ?? 0),
  );

  const seen = new Set<string>();
  // Keep every stored entry: missing pages are dropped after fetching, so later entries can fill the card.
  return [
    ...pinned.map((entry) => ({ ...entry, pinned: true })),
    ...recent.map((entry) => ({ ...entry, pinned: false })),
  ].filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });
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

async function retrieveEntry(notion: Client, entry: StoredEntry): Promise<Page | undefined> {
  if (entry.type !== "database") {
    try {
      return pageMapper(await notion.pages.retrieve({ page_id: entry.id }));
    } catch (error) {
      // Entries saved before the type was recorded, or databases, may not be pages.
      if (!isMissing(error) || entry.type === "page") {
        if (isUnauthorized(error)) throw error;
        return undefined;
      }
    }
  }

  try {
    return pageMapper(await notion.dataSources.retrieve({ data_source_id: entry.id }));
  } catch {
    // Fall through and try the database itself.
  }

  try {
    const database = await notion.databases.retrieve({ database_id: entry.id });
    const dataSourceId = "data_sources" in database ? database.data_sources[0]?.id : undefined;
    if (dataSourceId && dataSourceId !== entry.id) {
      return pageMapper(await notion.dataSources.retrieve({ data_source_id: dataSourceId }));
    }
    return pageMapper(database);
  } catch (error) {
    if (isUnauthorized(error)) throw error;
    return undefined;
  }
}

export async function loadPages(): Promise<LoadResult> {
  try {
    const notion = await getStoredNotionClient();
    if (!notion) return { status: "signed-out" };

    const entries = await readEntries();
    const results = await Promise.allSettled(entries.map((entry) => retrieveEntry(notion, entry)));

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
  }
}

async function openInNotion(page: Page) {
  if (!page.url) return;
  const open_in = getPreferenceValues<Preferences>().open_in;
  const url = urlForPreferredMethod(page.url, open_in);
  try {
    await openPageUrl(url, open_in);
  } catch {
    // Fallback: let the OS pick the handler.
    await open(url);
  }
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
                <Action title="Open in Notion" icon="notion-logo.png" onAction={() => openInNotion(page)} />
                {page.url && isNotionApp(open_in) && <Action.OpenInBrowser title="Open in Browser" url={page.url} />}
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
