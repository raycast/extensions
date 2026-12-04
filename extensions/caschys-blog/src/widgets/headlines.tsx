import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { htmlToPlainText, loadArticles, safeParseDate, type Article } from "../utils";

function headlineRows(articles: Article[]) {
  const seen = new Set<string>();
  return [...articles]
    .sort((a, b) => safeParseDate(b.pubDate) - safeParseDate(a.pubDate))
    .flatMap((article) => {
      const url = URL.parse(article.link);
      const id = article.guid || article.link;
      if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || seen.has(id))
        return [];
      seen.add(id);
      return [{ ...article, id, title: htmlToPlainText(article.title) }];
    })
    .slice(0, 12);
}

export default function Headlines() {
  const force = useRef(false);
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const refresh = force.current;
      force.current = false;
      return loadArticles("headlines", refresh);
    },
    [],
    { onError: () => {} },
  );
  const rows = headlineRows(data?.articles ?? []);
  const cachedAt = data?.stale ? `Cached ${new Date(data.timestamp).toLocaleString()}` : undefined;
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Latest Articles"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "latest-articles", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Refresh Headlines"
            icon={Icon.ArrowClockwise}
            onAction={async () => {
              force.current = true;
              await revalidate();
            }}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Feed unavailable" : "No headlines"}
        subtitle={error ? "Refresh to try again" : "Check again later"}
      />
      {rows.map((article) => {
        const published = safeParseDate(article.pubDate);
        const time = published
          ? new Date(published).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "";
        const subtitle = [cachedAt, time, article.categories?.[0]].filter(Boolean).join(" · ");
        return (
          <Widget.List.Item
            key={article.id}
            id={article.id}
            title={article.title}
            subtitle={subtitle}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Article" url={article.link} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
