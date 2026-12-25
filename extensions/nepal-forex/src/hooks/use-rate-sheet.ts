import { useCachedPromise } from "@raycast/utils";
import { useMemo } from "react";
import { fetchRateSheet } from "../lib/banks";
import { describePublished, PublishedInfo } from "../lib/dates";
import { BankId, Rate, RateSheet } from "../lib/types";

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
 * Loads the selected bank's latest published rates. Results are cached on disk per bank, so every command and the
 * widget open instantly with the last sheet while a fresh one loads in the background.
 *
 * @param silent - Don't show a failure toast (background contexts like the menu bar and widget).
 */
export function useRateSheet(bank: BankId, { silent = false }: { silent?: boolean } = {}): RateSheetState {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchRateSheet, [bank], {
    keepPreviousData: false,
    ...(silent ? { onError: () => undefined } : { failureToastOptions: { title: "Couldn't load exchange rates" } }),
  });

  // A cached sheet from another bank must never be shown for the selected one.
  const sheet = data?.bank === bank ? data : undefined;

  const rates = useMemo(() => new Map((sheet?.rates ?? []).map((r) => [r.code, r])), [sheet]);
  const published = useMemo(() => (sheet ? describePublished(sheet.publishedAt) : undefined), [sheet]);

  return { sheet, rates, published, isLoading, error, revalidate };
}
