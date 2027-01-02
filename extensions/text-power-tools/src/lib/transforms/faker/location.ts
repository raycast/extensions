import { faker as fakerEN } from "@faker-js/faker/locale/en";
import { Continent } from "../../continents";
import { normalizeCount } from "../../params";
import { joinLines } from "../../types";
import { generateRandomCoordinates } from "../generateCoordinates";

export type FakeLocationField =
  | "continent"
  | "country"
  | "countryCode"
  | "state"
  | "city"
  | "district"
  | "address"
  | "zipCode"
  | "phoneNumber"
  | "recordCsv"
  | "recordJson"
  | "coordinatesGlobal"
  | "coordinatesAfrica"
  | "coordinatesAsia"
  | "coordinatesEurope"
  | "coordinatesNorthAmerica"
  | "coordinatesSouthAmerica";

export interface FakeLocationRecord {
  city: string;
  country: string;
  countryCode: string;
  latitude: number;
  longitude: number;
}

export const COHERENT_CITIES: readonly FakeLocationRecord[] = [
  { city: "Tokyo", country: "Japan", countryCode: "JP", latitude: 35.6762, longitude: 139.6503 },
  { city: "New York", country: "United States", countryCode: "US", latitude: 40.7128, longitude: -74.006 },
  { city: "London", country: "United Kingdom", countryCode: "GB", latitude: 51.5072, longitude: -0.1276 },
  { city: "Paris", country: "France", countryCode: "FR", latitude: 48.8566, longitude: 2.3522 },
  { city: "Berlin", country: "Germany", countryCode: "DE", latitude: 52.52, longitude: 13.405 },
  { city: "Tehran", country: "Iran", countryCode: "IR", latitude: 35.6892, longitude: 51.389 },
  { city: "Cairo", country: "Egypt", countryCode: "EG", latitude: 30.0444, longitude: 31.2357 },
  { city: "Sydney", country: "Australia", countryCode: "AU", latitude: -33.8688, longitude: 151.2093 },
  { city: "São Paulo", country: "Brazil", countryCode: "BR", latitude: -23.5505, longitude: -46.6333 },
  { city: "Toronto", country: "Canada", countryCode: "CA", latitude: 43.6532, longitude: -79.3832 },
  { city: "Mumbai", country: "India", countryCode: "IN", latitude: 19.076, longitude: 72.8777 },
  { city: "Seoul", country: "South Korea", countryCode: "KR", latitude: 37.5665, longitude: 126.978 },
  { city: "Madrid", country: "Spain", countryCode: "ES", latitude: 40.4168, longitude: -3.7038 },
  { city: "Rome", country: "Italy", countryCode: "IT", latitude: 41.9028, longitude: 12.4964 },
  { city: "Amsterdam", country: "Netherlands", countryCode: "NL", latitude: 52.3676, longitude: 4.9041 },
  { city: "Istanbul", country: "Turkey", countryCode: "TR", latitude: 41.0082, longitude: 28.9784 },
  { city: "Dubai", country: "United Arab Emirates", countryCode: "AE", latitude: 25.2048, longitude: 55.2708 },
  { city: "Singapore", country: "Singapore", countryCode: "SG", latitude: 1.3521, longitude: 103.8198 },
  { city: "Mexico City", country: "Mexico", countryCode: "MX", latitude: 19.4326, longitude: -99.1332 },
  { city: "Buenos Aires", country: "Argentina", countryCode: "AR", latitude: -34.6037, longitude: -58.3816 },
  { city: "Lagos", country: "Nigeria", countryCode: "NG", latitude: 6.5244, longitude: 3.3792 },
  { city: "Johannesburg", country: "South Africa", countryCode: "ZA", latitude: -26.2041, longitude: 28.0473 },
  { city: "Nairobi", country: "Kenya", countryCode: "KE", latitude: -1.2921, longitude: 36.8219 },
  { city: "Bangkok", country: "Thailand", countryCode: "TH", latitude: 13.7563, longitude: 100.5018 },
  { city: "Stockholm", country: "Sweden", countryCode: "SE", latitude: 59.3293, longitude: 18.0686 },
  { city: "Zurich", country: "Switzerland", countryCode: "CH", latitude: 47.3769, longitude: 8.5417 },
  { city: "Vienna", country: "Austria", countryCode: "AT", latitude: 48.2082, longitude: 16.3738 },
  { city: "Warsaw", country: "Poland", countryCode: "PL", latitude: 52.2297, longitude: 21.0122 },
  { city: "Jakarta", country: "Indonesia", countryCode: "ID", latitude: -6.2088, longitude: 106.8456 },
  { city: "Auckland", country: "New Zealand", countryCode: "NZ", latitude: -36.8485, longitude: 174.7633 },
];

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

const COORDINATE_FIELD_TO_CONTINENT: Partial<Record<FakeLocationField, Continent | undefined>> = {
  coordinatesGlobal: undefined,
  coordinatesAfrica: "Africa",
  coordinatesAsia: "Asia",
  coordinatesEurope: "Europe",
  coordinatesNorthAmerica: "NorthAmerica",
  coordinatesSouthAmerica: "SouthAmerica",
};

export function generateFakeLocation(field: FakeLocationField, count: number): string {
  if (field in COORDINATE_FIELD_TO_CONTINENT) {
    return generateRandomCoordinates(COORDINATE_FIELD_TO_CONTINENT[field], count);
  }
  const n = normalizeCount(count);
  if (field === "recordCsv" || field === "recordJson") {
    const records = Array.from(
      { length: n },
      () => COHERENT_CITIES[Math.floor(Math.random() * COHERENT_CITIES.length)],
    );
    if (field === "recordJson") {
      return JSON.stringify(records, null, 2);
    }
    const header = "city,country,countryCode,latitude,longitude";
    const rows = records.map((r) =>
      [r.city, r.country, r.countryCode, r.latitude.toFixed(4), r.longitude.toFixed(4)].map(escapeCsvCell).join(","),
    );
    return joinLines([header, ...rows]);
  }
  return joinLines(
    Array.from({ length: n }, () => {
      switch (field) {
        case "continent":
          return fakerEN.location.continent();
        case "country":
          return fakerEN.location.country();
        case "countryCode":
          return fakerEN.location.countryCode();
        case "state":
          return fakerEN.location.state();
        case "city":
          return fakerEN.location.city();
        case "district":
          return fakerEN.location.county();
        case "address":
          return fakerEN.location.streetAddress();
        case "zipCode":
          return fakerEN.location.zipCode();
        case "phoneNumber":
          return fakerEN.phone.number();
        default:
          throw new Error(`Unknown location field: "${String(field)}".`);
      }
    }),
  );
}
