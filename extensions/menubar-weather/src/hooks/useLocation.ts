import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { Preferences } from "../types/preferences";
import { getGeoLocation } from "../utils/weather-utils";

export function useLocation() {
  const { useCurrentLocation = false } = getPreferenceValues<Preferences>();
  const currentLocation = usePromise(() => getGeoLocation(), [], {
    execute: useCurrentLocation,
    failureToastOptions: { title: "Unable to get weather location" },
  });

  const configuredLocation = useCachedPromise(() => getGeoLocation(), [], {
    execute: !useCurrentLocation,
    keepPreviousData: false,
  });

  return useCurrentLocation ? currentLocation : configuredLocation;
}
