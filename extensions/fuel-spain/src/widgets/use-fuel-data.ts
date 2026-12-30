import { getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fuels, resolveFuel, rank } from "../core";
import { getData } from "../data";

export function useFuelData() {
  const prefs = getPreferenceValues<Preferences>();
  const fuel = resolveFuel(prefs.fuel);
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
