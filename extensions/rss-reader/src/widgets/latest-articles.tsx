import { Action, ActionPanel, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { getFavicon, usePromise } from "@raycast/utils";
import { useRef } from "react";
import { getFeeds, loadFeedArticles, markStoryAsRead, type Feed } from "../utils/feed-data";
import { getStoryGuid, getStoryPubDate } from "../utils/rss";

const FEED_TIMEOUT_MS = 10_000;

async function loadArticles(feed: Feed, refresh: boolean) {
  const { items, responseUrl, isStale } = await loadFeedArticles(feed.url, {
    refresh,
    timeout: FEED_TIMEOUT_MS,
    allowStale: true,
  });
  const articles = items.flatMap((item) => {
    const link = item.link?.trim();
    const url = link && URL.parse(link, responseUrl);
    if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) return [];

    const guid = getStoryGuid(item, feed.url);
    const date = getStoryPubDate(item, feed.timeZone);
    return [
      {
        id: JSON.stringify([feed.url, guid]),
        guid,
        title: item.title || "No title",
        source: feed.title,
        url: url.href,
        publishedAt: date ? Date.parse(date) || 0 : 0,
      },
    ];
  });
  return { articles, isStale };
}

async function loadLatestArticles(limit: number, refresh: boolean) {
  const feeds = await getFeeds();
  const results = await Promise.allSettled(feeds.map((feed) => loadArticles(feed, refresh)));
  const articles = results.flatMap((result) => (result.status === "fulfilled" ? result.value.articles : []));
  articles.sort((a, b) => b.publishedAt - a.publishedAt);

  const uniqueArticles = new Map<string, (typeof articles)[number]>();
  for (const article of articles) {
    if (!uniqueArticles.has(article.id)) uniqueArticles.set(article.id, article);
    if (uniqueArticles.size === limit) break;
  }

  return {
    articles: Array.from(uniqueArticles.values()),
    hasSubscriptions: feeds.length > 0,
    failed: results.some((result) => result.status === "rejected" || result.value.isStale),
  };
}

export default function LatestArticles() {
  const { articleCount } = getPreferenceValues<Preferences.Widgets.LatestArticles>();
  const limit = articleCount === "6" || articleCount === "9" ? Number(articleCount) : 3;
  const refreshRequested = useRef(false);
  const { data, isLoading, error, revalidate } = usePromise(
    (limit) => {
      const refresh = refreshRequested.current;
      refreshRequested.current = false;
      return loadLatestArticles(limit, refresh);
    },
    [limit],
    { onError: () => {} },
  );
  const needsSubscription = data?.hasSubscriptions === false;
  const articles = data?.articles ?? [];
  const needsRetry = articles.length === 0 && (!!error || data?.failed);
  const refreshArticles = (
    <Action
      title="Refresh Articles"
      icon={Icon.ArrowClockwise}
      onAction={() => {
        refreshRequested.current = true;
        return revalidate();
      }}
    />
  );

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {needsRetry && refreshArticles}
          {needsSubscription ? (
            <Action
              title="Add Subscription"
              icon={Icon.Plus}
              onAction={() => launchCommand({ name: "subscription-form", type: LaunchType.UserInitiated })}
            />
          ) : (
            <Action
              title="Read All Stories"
              icon={Icon.List}
              onAction={() => launchCommand({ name: "stories", type: LaunchType.UserInitiated })}
            />
          )}
          {!needsRetry && refreshArticles}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={needsSubscription ? "No Subscriptions" : needsRetry ? "Could Not Load Articles" : "No Articles"}
        subtitle={
          needsSubscription
            ? "Add a feed to see its latest articles."
            : needsRetry
              ? "Press Enter to try again."
              : undefined
        }
      />
      {articles.map((article) => (
        <Widget.List.Item
          key={article.id}
          id={article.id}
          title={article.title}
          icon={{ value: getFavicon(article.url, { fallback: Icon.Globe }), tooltip: article.source }}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                url={article.url}
                onOpen={async () => {
                  await markStoryAsRead(article.guid);
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
