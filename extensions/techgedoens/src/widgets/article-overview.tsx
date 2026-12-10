import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand, open } from "@raycast/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import { readCachedArticles, refreshArticleCache } from "../article-cache";
import { readArticleArchive, setArticleFavoriteStatus, setArticleReadStatusForArticle } from "../article-archive";
import { Article } from "../articles";
import { strings, translateCategory } from "../strings";

const MAX_WIDGET_ITEMS = 12;
const MAX_ARTICLE_ITEMS = MAX_WIDGET_ITEMS - 1;

type WidgetArticle = Article & {
  isFavorite: boolean;
  isRead: boolean;
};

type WidgetState = {
  articles: WidgetArticle[];
  archiveArticleCount: number;
  error?: string;
  isLoading: boolean;
  isStale: boolean;
};

const initialState: WidgetState = {
  articles: [],
  archiveArticleCount: 0,
  isLoading: true,
  isStale: false,
};

export default function ArticleOverviewWidget() {
  const [state, setState] = useState<WidgetState>(initialState);

  const loadArticles = useCallback(async () => {
    setState((currentState) => ({ ...currentState, error: undefined, isLoading: true }));

    try {
      const cachedArticles = readCachedArticles(MAX_ARTICLE_ITEMS) ?? [];
      let articles: Article[];
      let isStale = false;

      try {
        articles = await refreshArticleCache(MAX_ARTICLE_ITEMS);
      } catch (error) {
        if (cachedArticles.length === 0) {
          throw error;
        }

        articles = cachedArticles;
        isStale = true;
      }

      const archivedArticles = await readArticleArchive();
      const archivedArticlesById = new Map(archivedArticles.map((article) => [article.id, article]));

      setState({
        articles: articles.map((article) => {
          const archivedArticle = archivedArticlesById.get(article.id);
          return {
            ...article,
            isFavorite: archivedArticle?.isFavorite ?? false,
            isRead: archivedArticle?.isRead ?? false,
          };
        }),
        archiveArticleCount: archivedArticles.length,
        isLoading: false,
        isStale,
      });
    } catch (error) {
      setState({
        ...initialState,
        error: getErrorMessage(error),
        isLoading: false,
      });
    }
  }, []);

  useEffect(() => {
    void loadArticles();
  }, [loadArticles]);

  const unreadCount = useMemo(() => state.articles.filter((article) => !article.isRead).length, [state.articles]);
  const favoriteCount = useMemo(() => state.articles.filter((article) => article.isFavorite).length, [state.articles]);

  const updateArticle = useCallback(
    (articleId: string, update: Partial<Pick<WidgetArticle, "isFavorite" | "isRead">>) => {
      setState((currentState) => ({
        ...currentState,
        articles: currentState.articles.map((article) =>
          article.id === articleId ? { ...article, ...update } : article,
        ),
      }));
    },
    [],
  );

  const openArticle = useCallback(
    async (article: WidgetArticle) => {
      if (!article.isRead) {
        await setArticleReadStatusForArticle(article, true);
        updateArticle(article.id, { isRead: true });
      }

      await open(article.url);
    },
    [updateArticle],
  );

  const setReadStatus = useCallback(
    async (article: WidgetArticle, isRead: boolean) => {
      await setArticleReadStatusForArticle(article, isRead);
      updateArticle(article.id, { isRead });
    },
    [updateArticle],
  );

  const setFavoriteStatus = useCallback(
    async (article: WidgetArticle, isFavorite: boolean) => {
      await setArticleFavoriteStatus(article, isFavorite);
      updateArticle(article.id, { isFavorite });
    },
    [updateArticle],
  );

  const emptyStateTitle = state.error ? "Couldn’t Load Articles" : strings.noArticlesFound;
  const emptyStateSubtitle = state.error ? strings.checkConnection : strings.feedHasNoArticles;

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={state.isLoading}
      actions={
        <ActionPanel>
          <Action title={strings.latestArticles} icon={Icon.List} onAction={() => launchView("latest-articles")} />
          <Action title={strings.allArticles} icon={Icon.Tray} onAction={() => launchView("all-articles")} />
          <Action title={strings.reload} icon={Icon.RotateClockwise} onAction={loadArticles} />
          <Action.OpenInBrowser title="Open Techgedöns.de" url="https://tchgdns.de/" />
        </ActionPanel>
      }
    >
      {state.articles.length === 0 ? (
        <Widget.EmptyState title={emptyStateTitle} subtitle={emptyStateSubtitle} />
      ) : (
        <>
          <Widget.List.Item
            id="article-overview-summary"
            title={getUnreadLatestTitle(unreadCount)}
            subtitle={getOverviewSubtitle(state.archiveArticleCount, state.articles.length)}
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
              ...(state.isStale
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
                <Action title={strings.reload} icon={Icon.RotateClockwise} onAction={loadArticles} />
              </ActionPanel>
            }
          />
          {state.articles.map((article) => (
            <Widget.List.Item
              key={article.id}
              id={article.id}
              title={article.title}
              subtitle={getPrimaryCategory(article)}
              icon={getArticleIcon(article)}
              accessories={[{ text: formatPublishedDate(article.publishedAt) }]}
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

function formatPublishedDate(date: Date): string {
  return new Intl.DateTimeFormat(strings.locale, { dateStyle: "medium" }).format(date);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
