import { Effect, Schema } from "effect";
import { getCardById, runTeak } from "../lib/api";
import { decodeToolInput, ToolCardId } from "../lib/apiSchemas";

type Input = {
  /** The Teak card id to fetch. */
  cardId: string;
};

const InputSchema: Schema.Codec<Input, unknown> = Schema.Struct({
  cardId: ToolCardId,
});

const getCard = Effect.fn("tools.getCard")(function* (raw: unknown) {
  const { cardId } = yield* decodeToolInput(InputSchema)(raw);
  const card = yield* getCardById(cardId);
  return {
    aiSummary: card.aiSummary,
    aiTags: card.aiTags,
    appUrl: card.appUrl,
    cardId: card.id,
    content: card.content,
    createdAt: card.createdAt,
    isFavorited: card.isFavorited,
    notes: card.notes,
    tags: card.tags,
    title: card.title,
    type: card.type,
    updatedAt: card.updatedAt,
    url: card.url,
  };
});

export default function tool(input: Input) {
  return runTeak(getCard(input), "silent");
}
