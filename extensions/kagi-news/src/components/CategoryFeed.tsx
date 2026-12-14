// List content of a category, shared by both commands: stories, Today in History, Coming Up or the Chaos Index

import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { ReactNode } from "react";
import { FavoritesAction } from "./FavoritesAction";
import { useCategoryFeed } from "../hooks/useCategoryFeed";
import { Category, ComingUpEvent } from "../interfaces";
import { formatComingUpDate, stripHtml } from "../utils";
import { ArticleDetail } from "../views/ArticleDetail";
import { ChaosIndexDetail, getChaosLevel } from "../views/ChaosIndexDetail";
import { ComingUpDetail } from "../views/ComingUpDetail";
import { EventDetail } from "../views/EventDetail";

const HISTORY_SECTIONS = [
  { type: "event", title: "Events", icon: Icon.Clock },
  { type: "people", title: "People", icon: Icon.Person },
];

// Group events by date, keeping the API's chronological order
function groupByDate(events: ComingUpEvent[]): [string, ComingUpEvent[]][] {
  const groups = new Map<string, ComingUpEvent[]>();
  events.forEach((event) => groups.set(event.date, [...(groups.get(event.date) ?? []), event]));
  return [...groups];
}

interface CategoryFeedProps {
  feed: ReturnType<typeof useCategoryFeed>;
  category: Category | undefined;
  // Covers the category list too, so "nothing found" never flashes while it is still loading
  isLoading: boolean;
  errorActions?: ReactNode;
}

export function CategoryFeed({ feed, category, isLoading, errorActions }: CategoryFeedProps) {
  const { articles, events, comingUpEvents, chaosIndex, error } = feed;

  // Every item opens its own detail view, with the favorites toggle of the category alongside
  const actions = (title: string, target: ReactNode) => (
    <ActionPanel>
      <Action.Push title={title} icon={Icon.Eye} target={target} />
      <FavoritesAction category={category} />
    </ActionPanel>
  );

  if (error) {
    return (
      <List.EmptyView
        icon={Icon.ExclamationMark}
        title="Failed to Load Content"
        description={error}
        actions={errorActions ? <ActionPanel>{errorActions}</ActionPanel> : undefined}
      />
    );
  }

  if (feed.isChaosIndex) {
    return chaosIndex ? (
      <List.Item
        icon={Icon.Globe}
        title="Global Chaos Index"
        accessories={[{ tag: { value: `${chaosIndex.score}/100`, color: getChaosLevel(chaosIndex.score).color } }]}
        actions={actions("View Details", <ChaosIndexDetail {...chaosIndex} />)}
      />
    ) : (
      !isLoading && <List.EmptyView icon={Icon.ExclamationMark} title="No Chaos Index Data" />
    );
  }

  if (feed.isOnThisDay) {
    return events.length > 0
      ? HISTORY_SECTIONS.map(({ type, title, icon }) => (
          <List.Section key={type} title={title}>
            {events
              .filter((event) => event.type === type)
              .map((event, index) => (
                <List.Item
                  key={`${type}-${index}`}
                  icon={icon}
                  title={stripHtml(event.content)}
                  accessories={[{ tag: event.year }]}
                  actions={actions("View Event", <EventDetail event={event} />)}
                />
              ))}
          </List.Section>
        ))
      : !isLoading && <List.EmptyView icon={Icon.Calendar} title="No Events Found" />;
  }

  if (feed.isComingUp) {
    return comingUpEvents.length > 0
      ? groupByDate(comingUpEvents).map(([date, dayEvents]) => (
          <List.Section key={date} title={formatComingUpDate(date)}>
            {dayEvents.map((event) => (
              <List.Item
                key={`${date}-${event.title}`}
                icon={Icon.Calendar}
                title={event.title}
                accessories={[{ tag: `${event.stories.length} ${event.stories.length === 1 ? "story" : "stories"}` }]}
                actions={actions("View Event", <ComingUpDetail event={event} />)}
              />
            ))}
          </List.Section>
        ))
      : !isLoading && <List.EmptyView icon={Icon.Calendar} title="No Upcoming Events" />;
  }

  return articles.length > 0
    ? articles.map((article) => (
        <List.Item
          key={article.id}
          icon={article.emoji || Icon.Document}
          title={article.title}
          accessories={[{ tag: article.category }]}
          actions={actions("View Article", <ArticleDetail article={article} />)}
        />
      ))
    : !isLoading && <List.EmptyView icon={Icon.Document} title="No Articles Found" />;
}
