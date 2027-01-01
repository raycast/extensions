import { Icon } from "@raycast/api";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useTeakRead } from "../lib/atoms";
import { getCardTitle } from "../lib/cardDetailModel";
import { cardAtom } from "../lib/reads";
import { usePushedView } from "../lib/usePushedView";
import { CardsListCommand } from "./CardsListCommand";

interface SimilarCardsViewProps {
  cardId: string;
  title?: string;
}

const titleGiven = Atom.make(AsyncResult.initial<never, never>());

/** More Like This, opened from a card. */
export function SimilarCardsView(props: SimilarCardsViewProps) {
  usePushedView();
  return <SimilarCards {...props} />;
}

export function SimilarCards({ cardId, title }: SimilarCardsViewProps) {
  const liked = useTeakRead(title ? titleGiven : cardAtom(cardId));
  const resolvedTitle = title ?? (liked.data && getCardTitle(liked.data));

  const heading = resolvedTitle ? `Like: ${resolvedTitle}` : "Similar Cards";
  return (
    <CardsListCommand
      emptyDescription="Teak found nothing close in meaning to this card yet."
      emptyIcon={Icon.Stars}
      emptyTitle="No similar cards"
      navigationTitle={heading}
      scope={{ similarTo: cardId }}
      searchBarPlaceholder="Narrow these with tag:, fav, after:…"
      sectionTitle="Closest First"
      serverOrder
    />
  );
}
