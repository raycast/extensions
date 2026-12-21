import { Action, ActionPanel, Color, Icon, List, getPreferenceValues } from "@raycast/api";
import { showFailureToast, useFetch } from "@raycast/utils";
import { Flashcard, strengthLabel } from "./api";

type Page = { courseId: string; cards: Flashcard[]; nextCursor: string | null };

const strengthColor = [Color.Red, Color.Orange, Color.Yellow, Color.Green];

export default function Command() {
  const { apiKey } = getPreferenceValues<Preferences>();
  const { isLoading, data, pagination } = useFetch(
    (options) =>
      `https://api.yapkin.app/v1/flashcards?limit=100${options.cursor ? `&cursor=${encodeURIComponent(options.cursor)}` : ""}`,
    {
      headers: { Authorization: `Bearer ${apiKey.trim()}`, Accept: "application/json" },
      mapResult(result: Page) {
        return { data: result.cards, hasMore: Boolean(result.nextCursor), cursor: result.nextCursor ?? undefined };
      },
      keepPreviousData: true,
      initialData: [],
      onError: (error) => {
        showFailureToast(error, { title: "Couldn't load your flashcards" });
      },
    },
  );

  const cards = (data ?? []) as Flashcard[];

  return (
    <List isLoading={isLoading} pagination={pagination} searchBarPlaceholder="Search your flashcards">
      <List.EmptyView
        icon={Icon.Bookmark}
        title="No flashcards yet"
        description="Save one with the Save Flashcard command."
      />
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
