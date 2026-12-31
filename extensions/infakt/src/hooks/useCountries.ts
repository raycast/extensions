import { ApiPaths } from "@/api/helpers";
import { useEntities } from "@/hooks/useEntities";
import { CountryObject } from "@/types/country";
import { uniqueCountries } from "@/utils/clientForm";

export function useCountries() {
  const { data, isLoading } = useEntities<CountryObject>(ApiPaths.countries, { loadAll: true });

  return {
    countriesData: uniqueCountries(data),
    countriesIsLoading: isLoading,
  };
}
