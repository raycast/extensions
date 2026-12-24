import { Action, ActionPanel, Color, Icon, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { Flashcard, strengthLabel, yapkin } from "./api";

type Page = { courseId: string; cards: Flashcard[]; nextCursor: string | null };

const strengthColor = [Color.Red, Color.Orange, Color.Yellow, Color.Green];

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const { isLoading, data, error, pagination, revalidate } = usePromise(
    () => async (options: { page: number; cursor?: string }) => {
      const cursor = options.cursor ? `&cursor=${encodeURIComponent(options.cursor)}` : "";
      const result = await yapkin<Page>(`/flashcards?limit=100${cursor}`);
      return { data: result.cards, hasMore: Boolean(result.nextCursor), cursor: result.nextCursor ?? undefined };
    },
    [],
    { failureToastOptions: { title: "Couldn't load your flashcards" } },
  );

  const cards = data ?? [];
  const searching = searchText.trim().length > 0;
  const hasMore = Boolean(pagination?.hasMore) && !error;

  // The list filters the cards it has, so a search needs the rest of the deck loaded too.
  useEffect(() => {
    if (searching && hasMore && !isLoading) pagination?.onLoadMore();
  }, [searching, hasMore, isLoading, pagination]);

  return (
    <List
      isLoading={isLoading || (searching && hasMore)}
      pagination={pagination}
      filtering={true}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search your flashcards"
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load your flashcards"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : searching ? (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="No matching flashcards" />
      ) : (
        <List.EmptyView
          icon={Icon.Bookmark}
          title="No flashcards yet"
          description="Save one with the Save Flashcard command."
        />
      )}
      {cards.map((card) => (
        <List.Item
          key={card.id}
          title={card.text}
          subtitle={card.meaning}
          keywords={[card.meaning]}
          accessories={[
            ...(card.favorite ? [{ icon: Icon.Star, tooltip: "Favorite" }] : []),
            {
              tag: {
                value: strengthLabel(card.strength, card.known),
                color: card.known ? Color.SecondaryText : strengthColor[Math.max(0, Math.min(3, card.strength))],
              },
            },
            ...(card.dueAt && !card.known ? [{ date: new Date(card.dueAt), tooltip: "Next review" }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Phrase" content={card.text} />
              <Action.CopyToClipboard title="Copy Meaning" content={card.meaning} />
              <Action.OpenInBrowser title="Practice in Yapkin" url="https://learn.yapkin.app/practice" />
              {card.sourceUrl ? <Action.OpenInBrowser title="Open Source Page" url={card.sourceUrl} /> : null}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
