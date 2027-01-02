import { Effect, Schema } from "effect";
import { runTeak, searchCards } from "../lib/api";
import { decodeToolInput } from "../lib/apiSchemas";
import { toToolSearch } from "../lib/toolSearch";

type Input = {
  /** When true, list archived cards only; archived cards are left out by default. */
  archived?: boolean;
  /** Only include cards created after this timestamp (milliseconds since epoch). */
  createdAfter?: number;
  /** Only include cards created before this timestamp (milliseconds since epoch). */
  createdBefore?: number;
  /** "done" lists links marked read, watched, bought or done; "todo" lists articles, books, films, shows, podcasts, music, products, recipes, courses, events, apps and games not yet done. */
  done?: "done" | "todo";
  /** When true, limit results to favorited cards. */
  favorited?: boolean;
  /** Only cards in this folder: its name, or its id from list-folders. A smart folder lists the cards its search finds. */
  folder?: string;
  /** Maximum number of cards to return. Defaults to 10, max 50. */
  limit?: number;
  /** Find images by mood, such as "moody brutalist". */
  mood?: string;
  /** Optional free-text query to search across Teak cards. */
  query?: string;
  /** A card id: only the cards closest to it in meaning, never the card itself. */
  similarTo?: string;
  /** Sort by newest or oldest creation date, or shuffle for a random sample. With similarTo and no sort, the closest cards come first. */
  sort?: "newest" | "oldest" | "shuffle";
  /** Optional exact tag filter. Use "secret" or "hidden" to include hidden cards. */
  tag?: string;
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
  archived: Schema.optionalKey(Schema.Boolean),
  createdAfter: Schema.optionalKey(Schema.Finite),
  createdBefore: Schema.optionalKey(Schema.Finite),
  done: Schema.optionalKey(Schema.Literals(["done", "todo"])),
  favorited: Schema.optionalKey(Schema.Boolean),
  folder: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.Finite),
  mood: Schema.optionalKey(Schema.String),
  query: Schema.optionalKey(Schema.String),
  similarTo: Schema.optionalKey(Schema.String),
  sort: Schema.optionalKey(Schema.Literals(["newest", "oldest", "shuffle"])),
  tag: Schema.optionalKey(Schema.String),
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

const search = Effect.fn("tools.searchCards")(function* (raw: unknown) {
  const input = yield* decodeToolInput(InputSchema)(raw);
  const result = yield* searchCards(
    toToolSearch(input, Math.max(1, Math.min(input.limit ?? 10, 50))),
  );
  return result.items.map((card) => ({
    aiSummary: card.aiSummary,
    appUrl: card.appUrl,
    cardId: card.id,
    content: card.content,
    isArchived: Boolean(card.isArchived),
    isDone: typeof card.completedAt === "number",
    isFavorited: card.isFavorited,
    notes: card.notes,
    tags: card.tags,
    title: card.title,
    type: card.type,
    url: card.url,
  }));
});

export default function tool(input: Input = {}) {
  return runTeak(search(input), "silent");
}
