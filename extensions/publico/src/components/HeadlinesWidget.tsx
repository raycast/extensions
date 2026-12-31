import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { WIDGET_ITEM_LIMIT, WidgetFeed } from "../widgetFeeds";
import { openFeedCommand } from "../widgetActions";
import {
  getArticleDate,
  getArticleIcon,
  getArticleUrl,
  resolvePublishedDate,
  stripHtml,
} from "../utils/article";
import { formatAge } from "../utils/formatDate";
import { getShortErrorMessage } from "../utils/errors";
import { UNTITLED_ARTICLE } from "../constants";

function commandAction(feed: WidgetFeed) {
  return (
    <Action
      key="command"
      title={`Open ${feed.commandTitle}`}
      icon={Icon.List}
      onAction={() => openFeedCommand(feed)}
    />
  );
}

export function HeadlinesWidget({ feed }: { feed: WidgetFeed }) {
  // Keyed by the feed so each choice keeps its own cached result. Toasts throw
  // during a widget run, so errors are shown by the card's empty state.
  const { data, error, isLoading, revalidate } = useCachedPromise(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    (_feed: string) => feed.fetch(),
    [feed.feed],
    { keepPreviousData: true, onError: () => {} },
  );

  const now = new Date();
  const articles = (data ?? []).slice(0, WIDGET_ITEM_LIMIT);
  const errorMessage = getShortErrorMessage(error);

  // Clicking the card runs its first action.
  const cardActions = [
    commandAction(feed),
    <Action.OpenInBrowser key="web" title={feed.webTitle} url={feed.webUrl} />,
  ];
  const isEmpty = !isLoading && !errorMessage && articles.length === 0;
  if (isEmpty && feed.webFirstWhenEmpty) {
    cardActions.reverse();
  }

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {errorMessage ? (
            <Action
              title="Retry"
              icon={Icon.ArrowClockwise}
              onAction={() => revalidate()}
            />
          ) : null}
          {cardActions}
        </ActionPanel>
      }
    >
      {errorMessage ? (
        <Widget.EmptyState
          title="Couldn't Load Público"
          subtitle={errorMessage}
        />
      ) : (
        <Widget.EmptyState
          title={feed.emptyTitle}
          subtitle={feed.emptySubtitle}
        />
      )}
      {articles.map((article) => {
        const id = String(article.id);
        const url = getArticleUrl(article);
        const title =
          (article.titulo ? stripHtml(article.titulo) : "") || UNTITLED_ARTICLE;
        const date = getArticleDate(article);
        return (
          <Widget.List.Item
            key={id}
            id={id}
            title={title}
            icon={{
              value: getArticleIcon(article),
              tooltip: article.rubrica?.trim() || feed.label,
            }}
            accessories={
              date
                ? [
                    {
                      text: formatAge(date, now),
                      tooltip: resolvePublishedDate(article),
                    },
                  ]
                : []
            }
            actions={
              <ActionPanel>
                <Action.OpenInBrowser url={url} />
                <Action.CopyToClipboard title="Copy URL" content={url} />
                <Action.CopyToClipboard title="Copy Title" content={title} />
                {commandAction(feed)}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
