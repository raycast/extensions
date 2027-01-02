import type { Tool } from "@raycast/api";
import { Effect, Schema } from "effect";
import { runTeak, setCardFavorite } from "../lib/api";
import { decodeToolInput, ToolCardId } from "../lib/apiSchemas";

type Input = {
  /** The Teak card id to update. */
  cardId: string;
  /** Whether the card should be favorited (true) or unfavorited (false). */
  isFavorited: boolean;
};

const InputSchema: Schema.Codec<Input, unknown> = Schema.Struct({
  cardId: ToolCardId,
  isFavorited: Schema.Boolean,
});

const favorite = Effect.fn("tools.favoriteCard")(function* (raw: unknown) {
  const input = yield* decodeToolInput(InputSchema)(raw);
  const updated = yield* setCardFavorite(input.cardId, input.isFavorited);
  return {
    appUrl: updated.appUrl,
    cardId: updated.id,
    isFavorited: updated.isFavorited,
    title: updated.title,
  };
});

export default function tool(input: Input) {
  return runTeak(favorite(input), "silent");
}

export const confirmation: Tool.Confirmation<Input> = (input) =>
  // oxlint-disable-next-line teak/no-promise-code -- Raycast requires a Promise even for static tool confirmations.
  Promise.resolve({
    info: [
      { name: "Card ID", value: input.cardId },
      { name: "Action", value: input.isFavorited ? "Favorite" : "Unfavorite" },
    ],
    message: input.isFavorited
      ? "Mark this Teak card as a favorite?"
      : "Remove this Teak card from favorites?",
  });
