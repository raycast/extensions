import cityData from "../data/cities.json";

export type City = (typeof cityData)[number];

export const cities: City[] = cityData;

export function cityTitle(city: City) {
  return city.country ? `${city.name}, ${city.country}` : city.name;
}

export function searchable(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/_/g, " ")
    .toLowerCase();
}

export function cityKeywords(city: City) {
  return [searchable(city.name), city.country, searchable(city.timeZone)];
}

// A short query matches most cities through country and time zone names.
const MAX_CITY_SUGGESTIONS = 50;

export function searchCities(query: string) {
  const needle = searchable(query.trim());
  if (!needle) {
    return [];
  }
  const matches = cities.filter((city) => cityKeywords(city).some((keyword) => searchable(keyword).includes(needle)));
  const startsWithNeedle = (city: City) => searchable(city.name).startsWith(needle);
  return [...matches.filter(startsWithNeedle), ...matches.filter((city) => !startsWithNeedle(city))].slice(
    0,
    MAX_CITY_SUGGESTIONS,
  );
}
