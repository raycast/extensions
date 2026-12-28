import { KLocation, OpenMeteoWeather } from "../types/types";
import { useCachedPromise } from "@raycast/utils";
import { getOpenMeteoWeather, isValidWeatherResponse } from "../utils/axios-utils";
import { Cache } from "@raycast/api";
import { CacheKey } from "../utils/common-utils";

export interface LocatedWeather {
  location: Pick<KLocation, "latitude" | "longitude">;
  weather: OpenMeteoWeather;
}

export function isLocatedWeatherForLocation(data: unknown, location: KLocation | undefined): data is LocatedWeather {
  if (!location || typeof data !== "object" || data === null) return false;

  const candidate = data as Partial<LocatedWeather>;
  return (
    typeof candidate.location === "object" &&
    candidate.location !== null &&
    candidate.location.latitude === location.latitude &&
    candidate.location.longitude === location.longitude &&
    isValidWeatherResponse(candidate.weather)
  );
}

async function getLatestWeather(kLocation: KLocation | undefined): Promise<LocatedWeather | undefined> {
  if (!kLocation) return undefined;

  const weather = await getOpenMeteoWeather(kLocation.latitude.toString(), kLocation.longitude.toString());
  const locatedWeather: LocatedWeather = {
    location: { latitude: kLocation.latitude, longitude: kLocation.longitude },
    weather,
  };
  const cache = new Cache();
  cache.set(CacheKey.LATEST_WEATHER, JSON.stringify(locatedWeather));
  return locatedWeather;
}

export function useLatestWeather(kLocation: KLocation | undefined) {
  return useCachedPromise(
    (kLocation: KLocation | undefined) => {
      return getLatestWeather(kLocation);
    },
    [kLocation],
    { keepPreviousData: true },
  );
}
