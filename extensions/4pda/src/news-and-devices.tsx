import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, type LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ExtensionActionSection } from "./components/CommonActions";
import { DevDbDeviceView, NewsArticleView } from "./components/NewsAndDeviceViews";
import { JumpToPageForm } from "./components/TopicForms";
import { fourPda } from "./lib/client";
import { getErrorDescription } from "./lib/errors";
import { useScopedRequestState } from "./lib/hooks";
import {
  buildKeyValueTable,
  escapeMarkdownLinkLabel,
  escapeMarkdownText,
  formatCount,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
} from "./lib/markdown";
import type { DevDbSearchItem, NewsFeedItem } from "./lib/types";
import { SITE_ORIGIN } from "./lib/urls";

type FeedSectionMode = "all" | "news" | "articles" | "reviews" | "software" | "games" | "devdb";

const MODE_LABELS: Record<FeedSectionMode, string> = {
  all: "All News",
  news: "News",
  articles: "Articles",
  reviews: "Reviews",
  software: "Software",
  games: "Games",
  devdb: "DevDB Device Search",
};

export default function NewsAndDevicesCommand(props: LaunchProps) {
  const [mode, setMode] = useState<FeedSectionMode>("all");
  const [searchText, setSearchText] = useState(props.fallbackText ?? "");
  const [page, setPage] = useState(1);
  const [showDetail, setShowDetail] = useState(true);
  const abortable = useRef<AbortController | undefined>(undefined);

  const trimmedQuery = searchText.trim();
  const isDevDb = mode === "devdb";
  const shouldFetch = !isDevDb || trimmedQuery.length > 0;
  const requestKey = `${mode}|${trimmedQuery}|${page}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (
      activeMode: FeedSectionMode,
      query: string,
      pg: number,
    ): Promise<{
      key: string;
      articles: NewsFeedItem[];
      devices: DevDbSearchItem[];
      totalPages: number;
      hasNext: boolean;
    }> => {
      const key = `${activeMode}|${query}|${pg}`;
      activeFetchKeyRef.current = key;

      if (activeMode === "devdb") {
        if (!query) {
          return { key, articles: [], devices: [], totalPages: 1, hasNext: false };
        }
        const devices = await fourPda.searchDevDb(query, abortable.current?.signal);
        return { key, articles: [], devices, totalPages: 1, hasNext: false };
      }

      if (query) {
        const res = await fourPda.searchNews({ query, page: pg, signal: abortable.current?.signal });
        return {
          key,
          articles: res.items,
          devices: [],
          totalPages: res.total_pages ?? (res.has_next ? pg + 1 : pg),
          hasNext: res.has_next,
        };
      }

      const feed = await fourPda.getNewsFeed({
        category: activeMode === "all" ? undefined : activeMode,
        page: pg,
        signal: abortable.current?.signal,
      });
      return {
        key,
        articles: feed.items,
        devices: [],
        totalPages: feed.total_pages ?? (feed.has_next ? pg + 1 : pg),
        hasNext: feed.has_next,
      };
    },
    [mode, trimmedQuery, page],
    {
      abortable,
      execute: shouldFetch,
      failureToastOptions: {
        title: isDevDb ? "DevDB Search Failed" : "Failed to Load 4PDA News",
      },
    },
  );

  const activeData = data?.key === requestKey ? data : undefined;
  const { activeError, isKeyLoading } = useScopedRequestState(
    requestKey,
    activeFetchKeyRef,
    data?.key,
    error,
    isLoading,
  );
  const articles = activeData?.articles ?? [];
  const devices = activeData?.devices ?? [];
  const totalPages = activeData?.totalPages ?? 1;
  const hasNext = activeData?.hasNext ?? false;
  const itemCount = isDevDb ? devices.length : articles.length;
  const effectiveLoading = isKeyLoading(shouldFetch);

  return (
    <List
      isLoading={effectiveLoading}
      searchText={searchText}
      onSearchTextChange={(text) => {
        setSearchText(text);
        setPage(1);
      }}
      throttle
      isShowingDetail={showDetail && itemCount > 0}
      searchBarPlaceholder={
        isDevDb
          ? "Search smartphones, tablets, or smartwatches in 4PDA DevDB..."
          : "Search 4PDA tech news or leave empty for latest feed..."
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="News Category or DevDB"
          value={mode}
          onChange={(val) => {
            setMode(val as FeedSectionMode);
            setPage(1);
          }}
        >
          <List.Dropdown.Section title="4PDA News">
            <List.Dropdown.Item title="All News" value="all" icon={Icon.Book} />
            <List.Dropdown.Item title="News" value="news" icon={Icon.Megaphone} />
            <List.Dropdown.Item title="Articles" value="articles" icon={Icon.Document} />
            <List.Dropdown.Item title="Reviews" value="reviews" icon={Icon.Star} />
            <List.Dropdown.Item title="Software" value="software" icon={Icon.AppWindow} />
            <List.Dropdown.Item title="Games" value="games" icon={Icon.GameController} />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Device Database">
            <List.Dropdown.Item title="DevDB Device Search" value="devdb" icon={Icon.Mobile} />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {isDevDb && !trimmedQuery ? (
        <List.EmptyView
          icon={Icon.Mobile}
          title="Search 4PDA DevDB"
          description="Enter a device model name (for example, Pixel 9 Pro, Xiaomi 15, or Galaxy S25) to inspect full hardware specifications."
          actions={
            <ActionPanel>
              <Action title="Browse Latest News" icon={Icon.Book} onAction={() => setMode("all")} />
              <ExtensionActionSection webUrl={`${SITE_ORIGIN}/devdb/`} />
            </ActionPanel>
          }
        />
      ) : activeError && itemCount === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                primaryRefresh={!getErrorDescription(activeError).needsAuth}
                promoteAuthSetup={getErrorDescription(activeError).needsAuth}
                webUrl={isDevDb ? `${SITE_ORIGIN}/devdb/` : SITE_ORIGIN}
              />
            </ActionPanel>
          }
        />
      ) : itemCount === 0 && !effectiveLoading ? (
        <List.EmptyView
          icon={isDevDb ? Icon.Mobile : Icon.Book}
          title={isDevDb ? "No Devices Found" : "No Articles Found"}
          description={
            trimmedQuery
              ? `No ${isDevDb ? "DevDB devices" : "4PDA news articles"} matched "${trimmedQuery}".`
              : "No articles were returned for this section."
          }
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                primaryRefresh
                webUrl={isDevDb ? `${SITE_ORIGIN}/devdb/` : SITE_ORIGIN}
              />
            </ActionPanel>
          }
        />
      ) : isDevDb ? (
        <List.Section title={`DevDB Devices (${devices.length})`} subtitle={`Query: "${trimmedQuery}"`}>
          {devices.map((device) => {
            const detailMd = [
              `## ${escapeMarkdownText(device.title)}`,
              ...(device.thumbnail ? ["", `![${escapeMarkdownLinkLabel(device.title)}](${device.thumbnail})`] : []),
              "",
              buildKeyValueTable([
                ["DevDB Slug", escapeMarkdownText(device.slug)],
                ["Page", `[Open on 4pda.to](${device.url})`],
              ]),
            ].join("\n");

            return (
              <List.Item
                key={device.slug}
                title={device.title}
                subtitle={!showDetail ? device.slug : undefined}
                icon={{ source: Icon.Mobile, tintColor: Color.Blue }}
                detail={<List.Item.Detail markdown={detailMd} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Device">
                      <Action.Push
                        title="View Device Specs"
                        icon={Icon.Mobile}
                        target={<DevDbDeviceView slug={device.slug} initialTitle={device.title} />}
                      />
                      <Action.OpenInBrowser title="Open Device on 4PDA" url={device.url} />
                      <Action.CopyToClipboard
                        title="Copy Device URL"
                        content={device.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action
                        title={showDetail ? "Hide Detail Pane" : "Show Detail Pane"}
                        icon={Icon.Sidebar}
                        shortcut={modShortcut(["shift"], "d")}
                        onAction={() => setShowDetail((v) => !v)}
                      />
                    </ActionPanel.Section>
                    <ExtensionActionSection onRefresh={revalidate} webUrl={device.url} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : (
        <List.Section
          title={trimmedQuery ? `News Search (${articles.length})` : `${MODE_LABELS[mode]} (${articles.length})`}
          subtitle={`Page ${page} of ${Math.max(page, totalPages)}`}
        >
          {articles.map((article) => {
            const metaRows: Array<[string, string]> = [
              ...(article.author ? [["Author", escapeMarkdownText(article.author)] as [string, string]] : []),
              ...(article.published_at
                ? [["Published", escapeMarkdownText(formatDisplayDate(article.published_at))] as [string, string]]
                : []),
              ...(article.comments_count !== undefined
                ? [["Comments", formatCount(article.comments_count)] as [string, string]]
                : []),
            ];

            const detailMd = [
              `## ${escapeMarkdownText(article.title)}`,
              ...(article.thumbnail ? ["", `![${escapeMarkdownLinkLabel(article.title)}](${article.thumbnail})`] : []),
              ...(metaRows.length > 0 ? ["", buildKeyValueTable(metaRows, "Article Info", "Value")] : []),
              ...(article.excerpt ? ["", sanitizeMarkdownForRaycast(article.excerpt)] : []),
            ].join("\n");

            return (
              <List.Item
                key={article.article_id}
                title={article.title}
                subtitle={!showDetail ? article.author : undefined}
                icon={{ source: Icon.Book, tintColor: Color.Blue }}
                accessories={
                  !showDetail
                    ? [
                        ...(article.comments_count !== undefined
                          ? [{ text: `${formatCount(article.comments_count)} comments` }]
                          : []),
                        ...(article.published_at ? [{ text: formatDisplayDate(article.published_at) }] : []),
                      ]
                    : article.comments_count !== undefined
                      ? [{ text: formatCount(article.comments_count), icon: Icon.Bubble }]
                      : undefined
                }
                detail={<List.Item.Detail markdown={detailMd} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Article">
                      <Action.Push
                        title="Read Article"
                        icon={Icon.Book}
                        target={<NewsArticleView articleUrl={article.url} initialTitle={article.title} />}
                      />
                      <Action.OpenInBrowser title="Open Article in Browser" url={article.url} />
                      <Action.CopyToClipboard
                        title="Copy Article URL"
                        content={article.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Feed Controls">
                      {hasNext && (
                        <Action
                          title="Next Page"
                          icon={Icon.ArrowRight}
                          shortcut={modShortcut(["shift"], "arrowRight")}
                          onAction={() => setPage((p) => p + 1)}
                        />
                      )}
                      {page > 1 && (
                        <Action
                          title="Previous Page"
                          icon={Icon.ArrowLeft}
                          shortcut={modShortcut(["shift"], "arrowLeft")}
                          onAction={() => setPage((p) => Math.max(1, p - 1))}
                        />
                      )}
                      {totalPages > 1 && (
                        <Action.Push
                          title="Jump to Page"
                          icon={Icon.ArrowRightCircle}
                          shortcut={modShortcut(["shift"], "g")}
                          target={<JumpToPageForm currentPage={page} totalPages={totalPages} onJump={setPage} />}
                        />
                      )}
                      <Action
                        title={showDetail ? "Hide Detail Pane" : "Show Detail Pane"}
                        icon={Icon.Sidebar}
                        shortcut={modShortcut(["shift"], "d")}
                        onAction={() => setShowDetail((v) => !v)}
                      />
                    </ActionPanel.Section>
                    <ExtensionActionSection onRefresh={revalidate} webUrl={article.url} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
