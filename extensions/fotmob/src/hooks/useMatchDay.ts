import { useCachedPromise } from "@raycast/utils";
import type { EspnMatchDay } from "@/types/match-day";
import { fetchEspnMatchDay } from "@/utils/espn-client";

export function useMatchDay(date: Date) {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (date: Date): Promise<EspnMatchDay> => fetchEspnMatchDay(date),
    [date],
  );

  return { data, error, isLoading, revalidate };
}
