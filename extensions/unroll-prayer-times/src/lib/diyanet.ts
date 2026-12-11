/**
 * Which Isha angle Diyanet uses where. Diyanet works with 17° below the horizon in Turkey and most of
 * the world, and with 16° in the countries its high-latitude calendars cover ("Tespit Kriterleri",
 * admin.awqatsalah.com/api/PageAPI/GetById?id=34). AlAdhan's Diyanet method always uses 17°, so for
 * these countries Unroll asks AlAdhan for the same settings with 16° (see aladhan.ts).
 */

const HIGH_LATITUDE = 44.5;

/**
 * Countries where Diyanet uses 16° for Isha (ISO 3166-1 alpha-2). All 209 countries in Diyanet's list
 * were checked by reading Isha from one place in each (scripts/diyanet/countries.py, 2026-11-09):
 * these 40 use 16°, every other one 17°.
 */
export const ISHA_16 = new Set([
  "AT",
  "BA",
  "BE",
  "BY",
  "CA",
  "CH",
  "CN",
  "CZ",
  "DE",
  "DK",
  "EE",
  "FI",
  "FR",
  "GB",
  "GL",
  "HR",
  "HU",
  "IE",
  "IM",
  "IS",
  "IT",
  "KZ",
  "LI",
  "LT",
  "LU",
  "LV",
  "MD",
  "MN",
  "NL",
  "NO",
  "PL",
  "RO",
  "RS",
  "RU",
  "SE",
  "SI",
  "SJ",
  "SK",
  "UA",
  "US",
]);

/**
 * Countries on 17° that still reach 44.5° latitude. Every other 17° country lies closer to the
 * equator, where the latitude gives 17° as well, so only these need naming.
 */
const ISHA_17_FAR = new Set(["AR", "AU", "CL", "JP", "NZ", "UZ"]);

/**
 * Diyanet's Isha angle for a place, from its country code. Without one (or for a country Diyanet does
 * not list) 44.5° latitude decides, which agrees with Diyanet almost everywhere.
 */
export function diyanetIsha(lat: number, country: string | undefined): 16 | 17 {
  const cc = (country ?? "").toUpperCase();
  return ISHA_16.has(cc) || (!ISHA_17_FAR.has(cc) && Math.abs(lat) >= HIGH_LATITUDE) ? 16 : 17;
}
