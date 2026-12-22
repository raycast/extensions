import { cityMapping } from "city-timezones";
import { Timezone } from "../types/types";

export interface City {
  name: string;
  region: string;
  country: string;
  timezone: string;
  keywords: string[];
}

// Intl still returns some old CLDR names. Show their current IANA names instead.
const RENAMED_TIMEZONES: Record<string, string> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Coral_Harbour": "America/Atikokan",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Mendoza": "America/Argentina/Mendoza",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

export const allTimezones = [
  ...new Set([...Intl.supportedValuesOf("timeZone").map((timezone) => RENAMED_TIMEZONES[timezone] ?? timezone), "UTC"]),
].sort();

// Names people use that the dataset spells another way. Keys are "city, ISO country code".
const CITY_ALIASES: Record<string, string[]> = {
  "Bengaluru, IN": ["Bangalore"],
  "Ho Chi Minh City, VN": ["Saigon"],
  "New York, US": ["NYC"],
  "San Jose, US": ["Silicon Valley"],
};

// "Zürich" -> "zurich", "Washington, D.C." -> "washington dc"
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[.'’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();

// Largest cities first, so the best-known city with a name comes first.
const cities: City[] = cityMapping
  .filter((city) => city.timezone)
  .sort((a, b) => b.pop - a.pop)
  .map((city) => ({
    name: city.city,
    region: [...new Set([city.province, city.country])].filter(Boolean).join(", "),
    country: city.country,
    timezone: city.timezone,
    keywords: [city.city, ...(CITY_ALIASES[`${city.city}, ${city.iso2}`] ?? [])].map(normalize),
  }));

// True when a text, or a word in it, starts with the normalized query.
const matches = (text: string, query: string) => text.startsWith(query) || text.includes(` ${query}`);

// Matches cities whose name, or a word in it, starts with the search text.
export const searchCities = (searchText: string) => {
  const query = normalize(searchText);
  if (!query) {
    return [];
  }
  return cities.filter((city) => city.keywords.some((keyword) => matches(keyword, query))).slice(0, 10);
};

// Matches IANA timezones such as "UTC" or "Europe/Rome", for searches that match no city.
export const searchTimezones = (searchText: string) => {
  const query = normalize(searchText);
  return query ? allTimezones.filter((timezone) => matches(normalize(timezone), query)) : [];
};

// Matches a starred timezone by its alias or IANA name. An empty search matches all.
export const matchesStarred = (timezone: Timezone, searchText: string) => {
  const query = normalize(searchText);
  return !query || [timezone.alias ?? "", timezone.timezone].some((text) => matches(normalize(text), query));
};

// "Asia/Kolkata" -> "Kolkata", "America/Argentina/Buenos_Aires" -> "Buenos Aires"
export const timezoneCityName = (timezone: string) => (timezone.split("/").pop() ?? timezone).replaceAll("_", " ");
