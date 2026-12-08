import { withCache } from "@raycast/utils";
import { getPublicFoodCourts } from "./api";
import { clean } from "./format";

export type Coordinates = { latitude: number; longitude: number };

export type FoodCourtOption = {
  id: string;
  /** What the extension calls it: Isthara's name, tidied, or a clearer name where one is known. */
  title: string;
  /** The campus, office park or mall it's in. */
  site: string;
  city: string;
  /** Where it is on its site, when known. */
  location?: string;
  officialName: string;
  /** Delivery-only food courts need an address and a checkout this extension doesn't support, so they're browse-only. */
  deliveryOnly: boolean;
  coordinates?: Coordinates;
  vendorCount: number;
};

// Isthara's names for the IIT Hyderabad food courts are just numbers, and its coordinates for them are wrong,
// so these come from a student's pins on the campus map (2026-12-04).
const IITH = /^\s*iit\s+hyderabad\s+(\d)\b/i;
const IITH_COURTS: Record<string, { title: string; location: string } & Coordinates> = {
  "2": { title: "Old Canteen", location: "Near the old hostels", latitude: 17.59689, longitude: 78.12713 },
  "3": { title: "Mess B Food Court", location: "Opposite the new hostels", latitude: 17.59787, longitude: 78.12325 },
  "4": { title: "Mess B Cafés", location: "Next to the Mess B Food Court", latitude: 17.59791, longitude: 78.12356 },
  "5": { title: "Library Café", location: "Near the Library", latitude: 17.5925, longitude: 78.1247 },
};

/** "DLF FOOD COURT" → "DLF Food Court"; mixed-case names are kept as they are. */
export function tidyName(s: string | null | undefined): string {
  const t = clean(s);
  if (t !== t.toUpperCase()) return t;
  return t
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\b(Dlf|Iit|Mlr|Rmz|Fc|Mr|Btc)\b/g, (w) => w.toUpperCase());
}

function capitalise(s: string | null | undefined): string {
  return clean(s).replace(/\b\w/g, (c) => c.toUpperCase());
}

function validCoordinates(g: { latitude?: number | null; longitude?: number | null } | null | undefined) {
  const { latitude, longitude } = g ?? {};
  return typeof latitude === "number" && typeof longitude === "number" && (latitude !== 0 || longitude !== 0)
    ? { latitude, longitude }
    : undefined;
}

/** Every open Isthara food court with restaurants, grouped by city and site. */
export async function getFoodCourts(): Promise<FoodCourtOption[]> {
  const out: FoodCourtOption[] = [];
  for (const fc of await getPublicFoodCourts()) {
    if (!fc.foodCourtId || fc.active === false || !fc.vendorCount) continue;
    const officialName = clean(fc.foodCourtName);
    const deliveryOnly = /delivery/i.test(officialName);
    const iith = IITH_COURTS[IITH.exec(officialName)?.[1] ?? ""];
    out.push({
      id: fc.foodCourtId,
      title: iith?.title ?? tidyName(officialName),
      site: tidyName(fc.siteName) || tidyName(officialName),
      city: capitalise(fc.city) || capitalise(fc.state) || "Other",
      location: iith?.location,
      officialName,
      deliveryOnly,
      // Isthara's coordinates for delivery-only courts point nowhere useful.
      coordinates: iith
        ? { latitude: iith.latitude, longitude: iith.longitude }
        : deliveryOnly
          ? undefined
          : validCoordinates(fc.geolocation),
      vendorCount: fc.vendorCount,
    });
  }
  return out.sort(
    (a, b) =>
      a.city.localeCompare(b.city) ||
      a.site.localeCompare(b.site) ||
      Number(a.deliveryOnly) - Number(b.deliveryOnly) ||
      a.officialName.localeCompare(b.officialName, undefined, { numeric: true }),
  );
}

/** The food court list rarely changes, so it's fetched at most once a day (about 1 MB). Shared by commands and AI tools. */
export const cachedFoodCourts = withCache(getFoodCourts, { maxAge: 24 * 60 * 60_000 });

/** A food court name from an order or cart, in the same words the rest of the extension uses. */
export function friendlyCourtName(official: string | null | undefined): string | undefined {
  if (!official) return undefined;
  return IITH_COURTS[IITH.exec(official)?.[1] ?? ""]?.title ?? tidyName(official);
}

/**
 * Short labels for pickers. Most food courts are known by their own name; only names shared by several
 * get their city or site added, so long labels don't stretch the dropdown.
 */
export function courtLabels(courts: FoodCourtOption[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const c of courts) count.set(c.title, (count.get(c.title) ?? 0) + 1);
  return new Map(
    courts.map((c) => {
      // A court given a clearer name (IIT Hyderabad's) keeps its site in the label, so searching the site finds it.
      if (c.title !== tidyName(c.officialName) && !c.title.includes(c.site)) return [c.id, `${c.title}, ${c.site}`];
      if ((count.get(c.title) ?? 0) < 2) return [c.id, c.title];
      return [c.id, `${c.title}, ${c.site !== c.title ? c.site : c.city}`];
    }),
  );
}
