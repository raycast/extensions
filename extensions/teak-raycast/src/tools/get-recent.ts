import { Effect, Schema } from "effect";
import { runTeak, searchCards } from "../lib/api";
import { decodeToolInput } from "../lib/apiSchemas";

type Input = {
  /** Only include cards created after this timestamp (milliseconds since epoch). */
  createdAfter?: number;
  /** Only include cards created before this timestamp (milliseconds since epoch). */
  createdBefore?: number;
  /** When true, only include favorited cards. */
  favorited?: boolean;
  /** Maximum number of cards to return. Defaults to 10, max 50. */
  limit?: number;
  /** Optional card type filter. */
  type?:
    | "audio"
    | "document"
    | "image"
    | "link"
    | "palette"
    | "quote"
    | "text"
    | "video";
};

const InputSchema: Schema.Codec<Input> = Schema.Struct({
  createdAfter: Schema.optionalKey(Schema.Finite),
  createdBefore: Schema.optionalKey(Schema.Finite),
  favorited: Schema.optionalKey(Schema.Boolean),
  limit: Schema.optionalKey(Schema.Finite),
  type: Schema.optionalKey(
    Schema.Literals([
      "audio",
      "document",
      "image",
      "link",
      "palette",
      "quote",
      "text",
      "video",
    ]),
  ),
});

const recent = Effect.fn("tools.getRecent")(function* (raw: unknown) {
  const input = yield* decodeToolInput(InputSchema)(raw);
  const result = yield* searchCards({
    createdAfter: input.createdAfter,
    createdBefore: input.createdBefore,
    favorited: input.favorited,
    limit: Math.max(1, Math.min(input.limit ?? 10, 50)),
    sort: "newest",
    type: input.type,
  });
  return result.items.map((card) => ({
    aiSummary: card.aiSummary,
    appUrl: card.appUrl,
    cardId: card.id,
    content: card.content,
    createdAt: card.createdAt,
    isFavorited: card.isFavorited,
    tags: card.tags,
    title: card.title,
    type: card.type,
    url: card.url,
  }));
});

export default function tool(input: Input = {}) {
  return runTeak(recent(input), "silent");
}
