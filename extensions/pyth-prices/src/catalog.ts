import { DEFAULT_METADATA_SERVICE_URL } from "@pythnetwork/pyth-lazer-sdk";
import { useCachedPromise } from "@raycast/utils";
import { z } from "zod";
import { PythHttpError, pythFetch } from "./pythFetch";
import type { Feed } from "./watchlistStore";
import { FeedSchema } from "./watchlistStore";

const RowSchema = FeedSchema.extend({ asset_type: z.string() });

export async function getFeeds() {
  try {
    const rows = await pythFetch(
      `${DEFAULT_METADATA_SERVICE_URL}/v1/symbols?entitled_only=true`,
      z.array(z.unknown()),
      AbortSignal.timeout(10_000),
    );
    // One bad row shouldn't hide the rest, but an unreadable catalog isn't an empty one.
    const feeds = (rows ?? []).flatMap(
      (row) => RowSchema.safeParse(row).data ?? [],
    );
    if (rows?.length && feeds.length === 0) {
      throw new Error("No readable feeds");
    }
    return feeds
      .filter((feed) => feed.asset_type !== "funding-rate")
      .map(({ pyth_lazer_id, symbol }) => ({ pyth_lazer_id, symbol }));
  } catch (error) {
    if (error instanceof PythHttpError && [401, 403].includes(error.status)) {
      throw new Error("Check your Pyth Pro API key in extension settings.");
    } else {
      throw new Error("Couldn’t load feeds. Check your connection and retry.");
    }
  }
}

// The views render the error themselves, so skip the default toast.
export function useEntitledFeeds(execute = true) {
  return useCachedPromise(getFeeds, [], { execute, onError: () => undefined });
}

export function selectFeeds(feeds: Feed[], selection: string[]) {
  return selection.map((id) => {
    const feed = feeds.find((item) => String(item.pyth_lazer_id) === id);
    if (!feed) {
      throw new Error(
        "A selected feed is unavailable. Remove it and try again.",
      );
    } else {
      return feed;
    }
  });
}
