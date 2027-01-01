// Hook to fetch the content of a category in a batch: stories, Today in History / Coming Up events or the chaos index

import { useFetch } from "@raycast/utils";
import { useMemo } from "react";
import { ComingUpEvent, HistoricalEvent } from "../interfaces";
import { API_BASE_URL, storiesToArticles, StoryResponse } from "../utils";

// Shape of the content endpoints
interface FeedContent {
  stories?: StoryResponse[];
  events?: HistoricalEvent[] | ComingUpEvent[];
  chaosIndex?: number;
  chaosDescription?: string;
  chaosLastUpdated?: string;
}

// Sort by year, with events listed before people
function sortHistory(events: HistoricalEvent[]): HistoricalEvent[] {
  return ["event", "people"].flatMap((type) =>
    events.filter((event) => event.type === type).sort((a, b) => a.sort_year - b.sort_year),
  );
}

export function useCategoryFeed(batchId: string, categoryId: string, language: string) {
  const isOnThisDay = categoryId === "onthisday";
  const isChaosIndex = categoryId === "chaos";
  const isComingUp = categoryId === "comingup";

  // The special sections are served from their own endpoint, regular categories from their stories
  const section = isChaosIndex ? "chaos" : isOnThisDay ? "onthisday" : isComingUp ? "comingup" : "";
  const path = section || `categories/${encodeURIComponent(categoryId)}/stories`;
  const limit = section ? "" : "&limit=50";

  const {
    isLoading,
    data: content,
    error,
  } = useFetch<FeedContent>(
    `${API_BASE_URL}/api/batches/${encodeURIComponent(batchId)}/${path}?lang=${encodeURIComponent(language)}${limit}`,
    { execute: batchId !== "" && categoryId !== "" },
  );

  const feed = useMemo(
    () => ({
      articles: storiesToArticles(content?.stories ?? []),
      events: isOnThisDay ? sortHistory((content?.events ?? []) as HistoricalEvent[]) : [],
      comingUpEvents: isComingUp ? ((content?.events ?? []) as ComingUpEvent[]) : [],
      chaosIndex:
        isChaosIndex && (content?.chaosIndex || content?.chaosDescription)
          ? { score: content.chaosIndex ?? 0, description: content.chaosDescription ?? "" }
          : null,
    }),
    [content, isOnThisDay, isComingUp, isChaosIndex],
  );

  return { ...feed, isLoading, error: error?.message ?? null, isOnThisDay, isChaosIndex, isComingUp };
}
