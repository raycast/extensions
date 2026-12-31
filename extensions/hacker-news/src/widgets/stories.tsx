import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { getWidgetStories } from "../widget-stories";
import { Topic } from "../types";
import { unescape } from "lodash";

export default function StoriesWidget({ topic }: { topic: Topic }) {
  const {
    data: cachedData,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(getWidgetStories, [topic], { onError: () => {} });
  const data = error ? undefined : cachedData;
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 5 * 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  return (
    <Widget.List
      layout="tiles"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open Hacker News"
            url={topic === Topic.Newest ? "https://news.ycombinator.com/newest" : "https://news.ycombinator.com"}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={error ? "Couldn't load Hacker News" : "No stories"} subtitle={error?.message} />
      {data?.slice(0, 8).map((story) => {
        const commentsUrl = `https://news.ycombinator.com/item?id=${story.id}`;
        let url = commentsUrl;
        let source = "Hacker News";
        try {
          const article = new URL(story.url ?? commentsUrl);
          if (article.protocol === "https:" || article.protocol === "http:") {
            url = article.href;
            source = article.hostname.replace(/^www\./, "");
          }
        } catch {
          /* Use the discussion for stories without a valid article URL. */
        }
        const title = unescape(story.title ?? "Untitled story");
        const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
        const points = String(story.score ?? 0);
        const comments = String(story.descendants ?? 0);
        return (
          <Widget.List.Item
            key={story.id}
            id={String(story.id)}
            title={title}
            subtitle={source}
            icon={{ value: getFavicon(url, { fallback: "icon.png" }), tooltip: title }}
            accessories={[
              {
                text: { value: compact.format(story.score ?? 0), color: Color.Orange },
                icon: { source: Icon.ArrowUp, tintColor: Color.Orange },
                tooltip: `${points} upvotes${story.by ? ` · by ${story.by}` : ""}`,
              },
              { text: compact.format(story.descendants ?? 0), icon: Icon.Bubble, tooltip: `${comments} comments` },
            ]}
            actions={
              <ActionPanel>
                {url && <Action.OpenInBrowser title="Open Article" url={url} />}
                {commentsUrl && <Action.OpenInBrowser title="Open Comments" url={commentsUrl} />}
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
