import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getLatestCategoryArticles, stripReferenceMarkers } from "../utils";

const MAX_HEADLINES = 12;

interface HeadlinesWidgetProps {
  category: string;
  language: string;
}

export default function HeadlinesWidget({ category, language }: HeadlinesWidgetProps) {
  // Widgets can't show a toast outside an action, so errors are rendered on the card instead
  const {
    data: articles,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(getLatestCategoryArticles, [category, language, MAX_HEADLINES], { onError: () => {} });

  const actions = (
    <ActionPanel>
      <Action
        title="Open Daily News"
        icon={Icon.Globe}
        onAction={() => launchCommand({ name: "kagi-news", type: LaunchType.UserInitiated })}
      />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={actions}>
      {articles?.map((article) => (
        <Widget.List.Item
          key={article.id}
          id={article.id}
          title={article.title}
          icon={{
            value: { source: Icon.Paragraph, tintColor: Color.SecondaryText },
            tooltip: stripReferenceMarkers(article.summary),
          }}
          actions={
            <ActionPanel>
              <Action
                title="Open Article"
                icon={Icon.Eye}
                onAction={() =>
                  launchCommand({
                    name: "kagi-news",
                    type: LaunchType.UserInitiated,
                    context: { categoryId: category, articleId: article.id },
                  })
                }
              />
              {article.sources?.length ? (
                <Action.OpenInBrowser title="Read Source" url={article.sources[0].url} />
              ) : null}
            </ActionPanel>
          }
        />
      ))}
      {!isLoading && !articles?.length && (
        <Widget.EmptyState
          title={error ? "Couldn't Load Headlines" : "No Headlines"}
          subtitle={error ? "Check your connection and refresh" : "Nothing in this category today"}
        />
      )}
    </Widget.List>
  );
}
