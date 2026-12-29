import { Icon } from "@raycast/api";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { useTeakRead } from "../lib/atoms";
import { getCardTitle } from "../lib/cardDetailModel";
import { cardAtom } from "../lib/reads";
import { CardsListCommand } from "./CardsListCommand";

interface SimilarCardsViewProps {
  cardId: string;
  title?: string;
}

const titleGiven = Atom.make(AsyncResult.initial<never, never>());

export function SimilarCardsView({ cardId, title }: SimilarCardsViewProps) {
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
