import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { useCachedPromise, useLocalStorage } from "@raycast/utils";
import { useMemo } from "react";
import { Business, GradesClient } from "./api";

const LAST_BUSINESS_KEY = "lastBusinessId";

export function client(): GradesClient {
  const { apiKey } = getPreferenceValues<Preferences>();
  return new GradesClient(apiKey);
}

export async function rememberBusiness(uuid: string): Promise<void> {
  await LocalStorage.setItem(LAST_BUSINESS_KEY, uuid);
}

/**
 * The businesses the API key reaches and the one the user chose last (kept in LocalStorage). Falls back to the first
 * business when nothing was chosen yet or the saved one is no longer reachable.
 */
export function useBusinesses() {
  const businesses = useCachedPromise(() => client().listBusinesses(), [], { keepPreviousData: true });
  const saved = useLocalStorage<string>(LAST_BUSINESS_KEY);

  const business = useMemo<Business | undefined>(() => {
    const list = businesses.data ?? [];
    return list.find((item) => item.uuid === saved.value) ?? list[0];
  }, [businesses.data, saved.value]);

  return {
    businesses: businesses.data ?? [],
    business,
    isLoading: businesses.isLoading || saved.isLoading,
    error: businesses.error,
    revalidate: businesses.revalidate,
    setBusiness: async (uuid: string) => {
      await saved.setValue(uuid);
    },
  };
}
