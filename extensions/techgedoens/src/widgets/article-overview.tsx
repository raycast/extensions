import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand, open } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useCallback, useMemo, useRef } from "react";
import { readCachedArticles, refreshArticleCache } from "../article-cache";
import { readArticleArchive, setArticleFavoriteStatus, setArticleReadStatusForArticle } from "../article-archive";
import { Article } from "../articles";
import { strings, translateCategory } from "../strings";

const MAX_WIDGET_ITEMS = 12;
const MAX_ARTICLE_ITEMS = MAX_WIDGET_ITEMS - 1;
const WIDGET_FEED_TIMEOUT_MS = 8_000;

type WidgetArticle = Article & {
  isFavorite: boolean;
  isRead: boolean;
};

type WidgetData = {
  articles: WidgetArticle[];
  archiveArticleCount: number;
  isStale: boolean;
};

const initialData: WidgetData = {
  articles: [],
  archiveArticleCount: 0,
  isStale: false,
};

export default function ArticleOverviewWidget() {
  const abortable = useRef<AbortController>(null);
  const { data, error, isLoading, mutate, revalidate } = useCachedPromise(
    async () => loadWidgetData(abortable.current?.signal),
    [],
    {
      abortable,
      initialData,
      onError: () => undefined,
    },
  );

  const unreadCount = data.articles.length;
  const favoriteCount = useMemo(() => data.articles.filter((article) => article.isFavorite).length, [data.articles]);
  const isStale = data.isStale || Boolean(error && data.articles.length > 0);

  const updateArticle = useCallback(
    (currentData: WidgetData, articleId: string, update: Partial<Pick<WidgetArticle, "isFavorite" | "isRead">>) => {
      return {
        ...currentData,
        articles: currentData.articles
          .map((article) => (article.id === articleId ? { ...article, ...update } : article))
          .filter((article) => !article.isRead),
      };
    },
    [],
  );

  const openArticle = useCallback(
    async (article: WidgetArticle) => {
      if (!article.isRead) {
        await mutate(setArticleReadStatusForArticle(article, true), {
          optimisticUpdate: (currentData) => updateArticle(currentData, article.id, { isRead: true }),
          shouldRevalidateAfter: false,
        });
      }

      await open(article.url);
    },
    [mutate, updateArticle],
  );

  const setReadStatus = useCallback(
    async (article: WidgetArticle, isRead: boolean) => {
      await mutate(setArticleReadStatusForArticle(article, isRead), {
        optimisticUpdate: (currentData) => updateArticle(currentData, article.id, { isRead }),
        shouldRevalidateAfter: false,
      });
    },
    [mutate, updateArticle],
  );

  const setFavoriteStatus = useCallback(
    async (article: WidgetArticle, isFavorite: boolean) => {
      await mutate(setArticleFavoriteStatus(article, isFavorite), {
        optimisticUpdate: (currentData) => updateArticle(currentData, article.id, { isFavorite }),
        shouldRevalidateAfter: false,
      });
    },
    [mutate, updateArticle],
  );

  const emptyStateTitle = error ? "Couldn’t Load Articles" : "No Unread Articles";
  const emptyStateSubtitle = error ? strings.checkConnection : strings.noUnreadArticles;

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title={strings.latestArticles} icon={Icon.List} onAction={() => launchView("latest-articles")} />
          <Action title={strings.allArticles} icon={Icon.Tray} onAction={() => launchView("all-articles")} />
          <Action title={strings.reload} icon={Icon.RotateClockwise} onAction={revalidate} />
          <Action.OpenInBrowser title="Open Techgedöns.de" url="https://tchgdns.de/" />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={emptyStateTitle} subtitle={emptyStateSubtitle} />
      {data.articles.length > 0 && (
        <>
          <Widget.List.Item
            id="article-overview-summary"
            title={getUnreadLatestTitle(unreadCount)}
            subtitle={getOverviewSubtitle(data.archiveArticleCount, data.articles.length)}
            icon={{ source: Icon.Document, tintColor: Color.Blue }}
            accessories={[
              {
                icon: { source: Icon.Star, tintColor: favoriteCount > 0 ? Color.Yellow : Color.SecondaryText },
                text: `${favoriteCount}`,
                tooltip:
                  favoriteCount === 1
                    ? "1 favorite among the latest articles"
                    : `${favoriteCount} favorites among the latest articles`,
              },
              ...(isStale
                ? [
                    {
                      icon: { source: Icon.Clock, tintColor: Color.SecondaryText },
                      tooltip: "Showing cached articles because the feed could not be refreshed",
                    },
                  ]
                : []),
            ]}
            actions={
              <ActionPanel>
                <Action title={strings.allArticles} icon={Icon.Tray} onAction={() => launchView("all-articles")} />
                <Action title={strings.favorites} icon={Icon.Star} onAction={() => launchView("saved-articles")} />
                <Action title={strings.reload} icon={Icon.RotateClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
          {data.articles.map((article) => (
            <Widget.List.Item
              key={article.id}
              id={article.id}
              title={article.title}
              subtitle={getPrimaryCategory(article)}
              icon={getArticleIcon(article)}
              actions={
                <ActionPanel>
                  <Action title={strings.openInBrowser} icon={Icon.Globe} onAction={() => openArticle(article)} />
                  <Action
                    title={article.isRead ? strings.markUnread : strings.markRead}
                    icon={article.isRead ? Icon.Circle : Icon.CircleFilled}
                    onAction={() => setReadStatus(article, !article.isRead)}
                  />
                  <Action
                    title={article.isFavorite ? strings.removeReadLater : strings.saveForLater}
                    icon={article.isFavorite ? Icon.StarDisabled : Icon.Star}
                    onAction={() => setFavoriteStatus(article, !article.isFavorite)}
                  />
                  <Action.CopyToClipboard title={strings.copyArticleLink} content={article.url} />
                </ActionPanel>
              }
            />
          ))}
        </>
      )}
    </Widget.List>
  );
}

async function loadWidgetData(abortSignal: AbortSignal | undefined): Promise<WidgetData> {
  const cachedArticles = readCachedArticles(MAX_ARTICLE_ITEMS) ?? [];
  let articles: Article[];
  let isStale = false;

  try {
    const timeoutSignal = AbortSignal.timeout(WIDGET_FEED_TIMEOUT_MS);
    const signal = abortSignal ? AbortSignal.any([abortSignal, timeoutSignal]) : timeoutSignal;
    articles = await refreshArticleCache(MAX_ARTICLE_ITEMS, signal);
  } catch (error) {
    if (cachedArticles.length === 0) {
      throw error;
    }

    articles = cachedArticles;
    isStale = true;
  }

  const archivedArticles = await readArticleArchive();
  const archivedArticlesById = new Map(archivedArticles.map((article) => [article.id, article]));
  const unreadArticles = articles
    .map((article) => {
      const archivedArticle = archivedArticlesById.get(article.id);
      return {
        ...article,
        isFavorite: archivedArticle?.isFavorite ?? false,
        isRead: archivedArticle?.isRead ?? false,
      };
    })
    .filter((article) => !article.isRead);

  return {
    articles: unreadArticles,
    archiveArticleCount: archivedArticles.length,
    isStale,
  };
}

function launchView(name: "all-articles" | "latest-articles" | "saved-articles"): Promise<void> {
  return launchCommand({ name, type: LaunchType.UserInitiated });
}

function getOverviewSubtitle(archiveArticleCount: number, latestArticleCount: number): string {
  if (archiveArticleCount === 1) {
    return "1 article stored locally";
  }

  if (archiveArticleCount > 1) {
    return `${archiveArticleCount} articles stored locally`;
  }

  return `Among ${latestArticleCount} latest articles`;
}

function getUnreadLatestTitle(unreadCount: number): string {
  return unreadCount === 1 ? "1 unread latest article" : `${unreadCount} unread latest articles`;
}

function getPrimaryCategory(article: Article): string | undefined {
  const category = article.categories.find(Boolean);
  return category ? translateCategory(category) : undefined;
}

function getArticleIcon(article: WidgetArticle) {
  if (article.isFavorite) {
    return { value: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite" };
  }

  return {
    value: {
      source: article.isRead ? Icon.Circle : Icon.CircleFilled,
      tintColor: article.isRead ? Color.SecondaryText : Color.Blue,
    },
    tooltip: article.isRead ? strings.read : strings.unread,
  };
}
