import {
  Action,
  ActionPanel,
  Detail,
  getPreferenceValues,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import TurndownService from "turndown";
import {
  createFeverClient,
  type Article,
  type ArticleStatus,
  type ArticleView,
  type FeverClient,
} from "./fever";

const pageSize = 50;
const markdown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
});
markdown.remove(["script", "style", "noscript"]);

function articleTitle(article: Article) {
  return (
    article.title
      .replace(/\uFFFC/g, "")
      .replace(/\s+/g, " ")
      .trim() || "Untitled"
  );
}

function articleUrl(article: Article) {
  if (/^https?:\/\//i.test(article.url)) return article.url;
}

function ArticleDetail({
  initialArticle,
  preferences,
  onChange,
}: {
  initialArticle: Article;
  preferences: Preferences;
  onChange: (article: Article) => void;
}) {
  const [article, setArticle] = useState(initialArticle);
  const updating = useRef(false);
  const url = articleUrl(article);
  const body = markdown.turndown(article.html);

  async function mark(status: ArticleStatus) {
    if (updating.current) return;
    updating.current = true;
    try {
      await createFeverClient(preferences).mark(article.id, status);
      const updated = { ...article };
      if (status === "read" || status === "unread")
        updated.is_read = Number(status === "read");
      if (status === "saved" || status === "unsaved")
        updated.is_saved = Number(status === "saved");
      setArticle(updated);
      onChange(updated);
      const titles = {
        read: "Marked as Read",
        unread: "Marked as Unread",
        saved: "Saved for Later",
        unsaved: "Removed from Read Later",
      };
      await showToast({ style: Toast.Style.Success, title: titles[status] });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn’t Update Article" });
    } finally {
      updating.current = false;
    }
  }

  return (
    <Detail
      navigationTitle={articleTitle(article)}
      markdown={body || "No article preview available."}
      actions={
        <ActionPanel>
          {url && <Action.OpenInBrowser url={url} />}
          <Action
            icon={article.is_read ? Icon.Circle : Icon.CheckCircle}
            title={article.is_read ? "Mark as Unread" : "Mark as Read"}
            onAction={() => mark(article.is_read ? "unread" : "read")}
          />
          <Action
            icon={Icon.Bookmark}
            title={
              article.is_saved ? "Remove from Read Later" : "Save for Later"
            }
            onAction={() => mark(article.is_saved ? "unsaved" : "saved")}
          />
          {url && (
            <Action.CopyToClipboard title="Copy Article URL" content={url} />
          )}
        </ActionPanel>
      }
    />
  );
}

interface FeedFilter {
  id: number;
  title: string;
}

async function loadArticlePage(
  api: FeverClient,
  ids: number[],
  offset: number,
  feed?: FeedFilter,
) {
  while (offset < ids.length) {
    const articles = await api.articles(ids.slice(offset, offset + pageSize));
    offset += pageSize;
    const matches = feed
      ? articles.filter((article) => article.feed_id === feed.id)
      : articles;
    if (matches.length) return { articles: matches, offset };
  }
  return { articles: [], offset };
}

type ArticleCursor = Awaited<ReturnType<FeverClient["list"]>> & {
  offset: number;
};

function fetchArticles(
  preferences: Preferences,
  view: ArticleView,
  feed?: FeedFilter,
) {
  return async ({ cursor }: { cursor?: ArticleCursor }) => {
    const client = createFeverClient(preferences);
    const list = cursor ?? (await client.list(view));
    const { articles, offset } = await loadArticlePage(
      client,
      list.ids,
      cursor?.offset ?? 0,
      feed,
    );
    return {
      data: articles.map((article) => ({
        ...article,
        feedTitle: list.feeds.get(article.feed_id),
      })),
      hasMore: offset < list.ids.length,
      cursor: { ...list, offset },
    };
  };
}

export default function ArticleList({ feed }: { feed?: FeedFilter }) {
  const { baseUrl, username, feverPassword } =
    getPreferenceValues<Preferences>();
  const preferences = { baseUrl, username, feverPassword };
  const [view, setView] = useState<ArticleView>("unread");
  const {
    data: items = [],
    isLoading,
    error,
    pagination,
    revalidate,
    mutate,
  } = usePromise(fetchArticles, [preferences, view, feed], {
    failureToastOptions: { title: "Couldn’t Load Articles" },
  });

  return (
    <List
      isLoading={isLoading}
      navigationTitle={feed?.title}
      searchBarPlaceholder="Filter loaded articles"
      pagination={pagination}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Article View"
          value={view}
          onChange={(value) => setView(value === "saved" ? "saved" : "unread")}
        >
          <List.Dropdown.Item value="unread" title="Unread" />
          <List.Dropdown.Item value="saved" title="Read Later" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={error ? "Couldn’t Load Articles" : "No Articles"}
        description={error?.message}
        actions={
          <ActionPanel>
            <Action
              title="Refresh Articles"
              icon={Icon.ArrowClockwise}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
      {items.map((article) => {
        return (
          <List.Item
            key={article.id}
            title={articleTitle(article)}
            subtitle={article.feedTitle}
            accessories={article.is_read ? [{ text: "Read" }] : []}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Preview Article"
                  icon={Icon.Document}
                  target={
                    <ArticleDetail
                      initialArticle={article}
                      preferences={preferences}
                      onChange={(updated) => {
                        void mutate(undefined, {
                          optimisticUpdate: (previous = []) =>
                            previous.map((item) =>
                              item.id === updated.id
                                ? { ...item, ...updated }
                                : item,
                            ),
                          shouldRevalidateAfter: false,
                        });
                      }}
                    />
                  }
                />
                <Action
                  title="Refresh Articles"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
