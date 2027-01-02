import { Effect, Schema } from "effect";
import { listFolders, runTeak } from "../lib/api";
import { decodeToolInput } from "../lib/apiSchemas";

type Input = {
  /** Optional substring to filter folder names (case-insensitive). */
  filter?: string;
  /** Maximum number of folders to return. Defaults to 50. */
  limit?: number;
};

const InputSchema: Schema.Codec<Input> = Schema.Struct({
  filter: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.Finite),
});

const list = Effect.fn("tools.listFolders")(function* (raw: unknown) {
  const input = yield* decodeToolInput(InputSchema)(raw);
  const { items } = yield* listFolders;
  const normalizedFilter = input.filter?.trim().toLowerCase();
  const filtered = normalizedFilter
    ? items.filter((folder) =>
        folder.name.toLowerCase().includes(normalizedFilter),
      )
    : items;
  const limit = Math.max(1, Math.min(input.limit ?? 50, 200));
  return filtered.slice(0, limit).map((folder) => ({
    cardCount: folder.cardCount,
    folderId: folder.id,
    kind: folder.kind,
    name: folder.name,
    query: folder.query,
  }));
});

export default function tool(input: Input = {}) {
  return runTeak(list(input), "silent");
}
