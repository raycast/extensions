import { Effect, Schema } from "effect";
import { listTags, runTeak } from "../lib/api";
import { decodeToolInput } from "../lib/apiSchemas";

type Input = {
  /** Optional substring to filter tag names (case-insensitive). */
  filter?: string;
  /** Maximum number of tags to return. Defaults to 50. */
  limit?: number;
};

const InputSchema: Schema.Codec<Input> = Schema.Struct({
  filter: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.Finite),
});

const list = Effect.fn("tools.listTags")(function* (raw: unknown) {
  const input = yield* decodeToolInput(InputSchema)(raw);
  const { items } = yield* listTags;
  const normalizedFilter = input.filter?.trim().toLowerCase();
  const filtered = normalizedFilter
    ? items.filter((tag) => tag.name.toLowerCase().includes(normalizedFilter))
    : items;
  const limit = Math.max(1, Math.min(input.limit ?? 50, 200));
  return filtered.slice(0, limit).map((tag) => ({
    count: tag.count,
    name: tag.name,
  }));
});

export default function tool(input: Input = {}) {
  return runTeak(list(input), "silent");
}
