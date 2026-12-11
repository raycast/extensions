import { getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fuels, rank, type Preferences } from "../core";
import { getData } from "../data";

export function useFuelData() {
  const prefs = getPreferenceValues<Preferences>();
  const fuel = prefs.fuel || "g95";
  const { data, isLoading, error } = usePromise(async () => {
    const response = await getData();
    const result = rank(response.data, prefs, fuel);
    return {
      ...result,
      stale: response.stale,
      date: response.data.date,
      fetchedAt: response.data.fetchedAt,
    };
  }, []);
  return { data, isLoading, error, fuel, fuelLabel: fuels[fuel][0] };
}
