import { z } from "zod";
import { MAX_FEEDS } from "./consts";

export const FeedSchema = z.object({
  pyth_lazer_id: z.int().positive(),
  symbol: z.string().min(1),
});
export type Feed = z.infer<typeof FeedSchema>;

const ListSchema = z.object({
  feeds: z
    .array(FeedSchema)
    .min(1, "Choose at least one feed")
    .max(MAX_FEEDS, `Choose up to ${MAX_FEEDS} feeds`)
    .refine(
      (feeds) =>
        new Set(feeds.map((feed) => feed.pyth_lazer_id)).size === feeds.length,
      "Choose each feed once",
    ),
  name: z.string().trim().min(1, "Enter a watchlist name"),
});
const ListsSchema = z
  .tuple([ListSchema], ListSchema)
  .refine(
    (lists) =>
      new Set(lists.map((list) => list.name.toLowerCase())).size ===
      lists.length,
    "A watchlist with this name already exists",
  );
export type Watchlist = z.infer<typeof ListSchema>;
export type Watchlists = z.infer<typeof ListsSchema>;
/** Derives the next lists from the saved ones, which another command may have changed. */
export type UpdateWatchlists = (lists: Watchlists) => Watchlists;

// The first list is active, so saving a selection takes one storage write.
export function readWatchlists(stored: string | undefined): Watchlists {
  if (stored === undefined) {
    return [
      {
        feeds: [
          { pyth_lazer_id: 1, symbol: "Crypto.BTC/USD" },
          { pyth_lazer_id: 2, symbol: "Crypto.ETH/USD" },
        ],
        name: "Majors",
      },
    ];
  } else {
    return ListsSchema.parse(JSON.parse(stored));
  }
}

export function saveList(
  lists: Watchlists,
  name: string,
  feeds: Feed[],
  previousName?: string,
) {
  const list = { feeds, name };
  if (!previousName) {
    return ListsSchema.parse([list, ...lists]);
  } else if (lists.some((item) => item.name === previousName)) {
    return ListsSchema.parse(
      lists.map((item) => (item.name === previousName ? list : item)),
    );
  } else {
    throw new Error("This watchlist was renamed or deleted. Open it again.");
  }
}

export function activateList(lists: Watchlists, name: string) {
  return ListsSchema.parse([
    ...lists.filter((list) => list.name === name),
    ...lists.filter((list) => list.name !== name),
  ]);
}

export function removeList(lists: Watchlists, name: string) {
  return ListsSchema.parse(lists.filter((list) => list.name !== name));
}
