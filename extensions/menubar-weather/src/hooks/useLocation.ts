import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { Preferences } from "../types/preferences";
import { getGeoLocation } from "../utils/weather-utils";

export function useLocation() {
  const {
    cityName = "",
    latitude = "",
    longitude = "",
    useCurrentLocation = false,
  } = getPreferenceValues<Preferences>();
  const currentLocation = usePromise(
    () => getGeoLocation({ cityName, latitude, longitude, useCurrentLocation: true }),
    [],
    {
      execute: useCurrentLocation,
      failureToastOptions: { title: "Unable to get weather location" },
    },
  );

  const configuredLocation = useCachedPromise(
    (address: string, lat: string, lon: string) => getGeoLocation({ cityName: address, latitude: lat, longitude: lon }),
    [cityName, latitude, longitude],
    {
      execute: !useCurrentLocation,
      keepPreviousData: false,
      failureToastOptions: { title: "Unable to get weather location" },
    },
  );

  return useCurrentLocation ? currentLocation : configuredLocation;
}
