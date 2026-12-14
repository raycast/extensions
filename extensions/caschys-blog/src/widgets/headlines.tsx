import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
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
  const { headlineLayout, headlineCategory, headlineShowCategory, headlineShowDate } =
    getPreferenceValues<Preferences>();
  const category = headlineCategory?.trim().toLowerCase();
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
  const rows = headlineRows(data?.articles ?? []).filter(
    (row) => !category || row.categories?.some((c) => c.toLowerCase() === category),
  );
  const cachedAt = data?.stale ? `Cached ${new Date(data.timestamp).toLocaleString()}` : undefined;
  return (
    <Widget.List
      layout={headlineLayout === "tiles" ? "tiles" : "rows"}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Latest Articles"
            icon={Icon.List}
            onAction={async () => {
              try {
                await launchCommand({ name: "latest-articles", type: LaunchType.UserInitiated });
              } catch (error) {
                await showFailureToast(error, { title: "Could not open Latest Articles" });
              }
            }}
          />
          <Action
            title="Refresh Headlines"
            icon={Icon.ArrowClockwise}
            onAction={async () => {
              force.current = true;
              await revalidate();
            }}
          />
          <Action title="Widget Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Feed unavailable" : category ? "No recent headlines in this category" : "No headlines"}
        subtitle={
          cachedAt ||
          (error
            ? "Refresh to try again"
            : category
              ? "Choose another category in widget settings"
              : "Check again later")
        }
      />
      {rows.map((article) => {
        const published = safeParseDate(article.pubDate);
        const categoryText = headlineShowCategory !== false ? article.categories?.join(", ") : undefined;
        const time = headlineShowDate !== false && published ? new Date(published).toLocaleString() : undefined;
        const tooltip = [time, categoryText, cachedAt].filter(Boolean).join(" · ");
        return (
          <Widget.List.Item
            key={article.id}
            id={article.id}
            title={article.title}
            accessories={
              tooltip
                ? [
                    {
                      icon: cachedAt ? Icon.Clock : time ? Icon.Calendar : Icon.Tag,
                      tooltip: [tooltip, article.title].join("\n"),
                      ...(cachedAt ? { text: "Cached" } : {}),
                    },
                  ]
                : []
            }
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
