import { useCachedPromise } from "@raycast/utils";
import { useMemo } from "react";
import { fetchRateSheet } from "../lib/nrb";
import { describePublished, PublishedInfo } from "../lib/dates";
import { Rate, RateSheet } from "../lib/types";

export interface RateSheetState {
  sheet?: RateSheet;
  /** Rates keyed by currency code. */
  rates: ReadonlyMap<string, Rate>;
  published?: PublishedInfo;
  isLoading: boolean;
  error?: Error;
  revalidate: () => void;
}

/**
 * Loads Nepal Rastra Bank's latest published rates. Results are cached on disk, so every command and the
 * widgets open instantly with the last sheet while a fresh one loads in the background.
 *
 * @param silent - Don't show a failure toast (background contexts like the menu bar and widget).
 */
export function useRateSheet({ silent = false }: { silent?: boolean } = {}): RateSheetState {
  const {
    data: sheet,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(fetchRateSheet, [], {
    ...(silent ? { onError: () => undefined } : { failureToastOptions: { title: "Couldn't load exchange rates" } }),
  });

  const rates = useMemo(() => new Map((sheet?.rates ?? []).map((r) => [r.code, r])), [sheet]);
  const published = useMemo(() => (sheet ? describePublished(sheet.publishedAt) : undefined), [sheet]);

  return { sheet, rates, published, isLoading, error, revalidate };
}
