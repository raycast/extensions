import {
  Action,
  ActionPanel,
  Detail,
  getPreferenceValues,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { NodeHtmlMarkdown } from "node-html-markdown";
import { useEffect, useRef, useState } from "react";
import {
  createFeverClient,
  type Article,
  type ArticleStatus,
  type ArticleView,
  type FeverClient,
  type Preferences,
} from "./fever";

const pageSize = 50;
const markdown = new NodeHtmlMarkdown();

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
  client,
  onChange,
}: {
  initialArticle: Article;
  client: FeverClient;
  onChange: (article: Article) => void;
}) {
  const [article, setArticle] = useState(initialArticle);
  const updating = useRef(false);
  const url = articleUrl(article);
  const body = markdown.translate(
    article.html.replace(
      /<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,
      "",
    ),
  );

  async function mark(status: ArticleStatus) {
    if (updating.current) return;
    updating.current = true;
    try {
      await client.mark(article.id, status);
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
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn’t Update Article",
        message: String(error),
      });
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
            title={article.is_read ? "Mark as Unread" : "Mark as Read"}
            onAction={() => mark(article.is_read ? "unread" : "read")}
          />
          <Action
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

export default function ArticleList({ feed }: { feed?: FeedFilter }) {
  const { baseUrl, username, feverPassword } =
    getPreferenceValues<Preferences>();
  const [view, setView] = useState<ArticleView>("unread");
  const [items, setItems] = useState<Article[]>([]);
  const [feeds, setFeeds] = useState(new Map<number, string>());
  const [ids, setIds] = useState<number[]>([]);
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const client = useRef<FeverClient | null>(null);
  const listRevision = useRef(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    async function load() {
      try {
        const api = createFeverClient({ baseUrl, username, feverPassword });
        const result = await api.list(view);
        const first = await loadArticlePage(api, result.ids, 0, feed);
        if (!active) return;
        client.current = api;
        setFeeds(result.feeds);
        setIds(result.ids);
        setItems(first.articles);
        setOffset(first.offset);
      } catch (failure) {
        if (active)
          setError(
            failure instanceof Error ? failure.message : String(failure),
          );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [baseUrl, username, feverPassword, view, reload, feed]);

  function reset() {
    listRevision.current += 1;
    setItems([]);
    setIds([]);
    setOffset(0);
    setError("");
    setLoading(true);
  }

  function refresh() {
    reset();
    setReload((count) => count + 1);
  }

  async function loadMore() {
    const api = client.current;
    if (!api || isLoading) return;

    const revision = listRevision.current;
    setLoading(true);
    try {
      const next = await loadArticlePage(api, ids, offset, feed);
      if (revision !== listRevision.current) return;
      setItems((previous) => [...previous, ...next.articles]);
      setOffset(next.offset);
    } catch (failure) {
      if (revision === listRevision.current) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Couldn’t Load More Articles",
          message: String(failure),
        });
      }
    } finally {
      if (revision === listRevision.current) setLoading(false);
    }
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={feed?.title}
      searchBarPlaceholder="Filter loaded articles"
      pagination={{
        hasMore: offset < ids.length,
        onLoadMore: loadMore,
        pageSize,
      }}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Article View"
          value={view}
          onChange={(value) => {
            if (value === view) return;
            reset();
            setView(value as ArticleView);
          }}
        >
          <List.Dropdown.Item value="unread" title="Unread" />
          <List.Dropdown.Item value="saved" title="Read Later" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={error ? "Couldn’t Load Articles" : "No Articles"}
        description={error || undefined}
        actions={
          <ActionPanel>
            <Action title="Refresh Articles" onAction={refresh} />
          </ActionPanel>
        }
      />
      {items.map((article) => {
        const api = client.current;
        if (!api) return null;
        return (
          <List.Item
            key={article.id}
            title={articleTitle(article)}
            subtitle={feeds.get(article.feed_id)}
            accessories={article.is_read ? [{ text: "Read" }] : []}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Preview Article"
                  target={
                    <ArticleDetail
                      initialArticle={article}
                      client={api}
                      onChange={(updated) =>
                        setItems((previous) =>
                          previous.map((item) =>
                            item.id === updated.id ? updated : item,
                          ),
                        )
                      }
                    />
                  }
                />
                <Action title="Refresh Articles" onAction={refresh} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
