// Client of the Apify Actor "Google Hotels Scraper": the searches run there, with the user's own token.
const API = "https://api.apify.com/v2/acts/clearcaption~google-hotels-scraper/run-sync-get-dataset-items";

export type Search = {
  place: string;
  checkIn: string;
  nights: number;
  adults: number;
  currency: string;
  maxHotels: number;
};

export type Offer = {
  vendor: string;
  isOfficialSite: boolean;
  pricePerNight: number | null;
  pricePerNightDisplay: string | null;
  totalPrice: number | null;
  totalPriceDisplay: string | null;
  freeCancellationUntil: string | null;
  bookingUrl: string | null;
};

export type Hotel = {
  hotelId: string | null;
  name: string;
  hotelClass: string | null;
  rating: number | null;
  reviewCount: number | null;
  pricePerNight: number | null;
  pricePerNightDisplay: string | null;
  totalPrice: number | null;
  totalPriceDisplay: string | null;
  dealLabel: string | null;
  website: string | null;
  googleHotelsUrl: string | null;
  googleMapsUrl: string | null;
  bookingPrices?: Offer[] | null;
};

export type SortOrder = "google" | "price" | "rating";

async function run(input: Record<string, unknown>, token: string, signal?: AbortSignal): Promise<Hotel[]> {
  const r = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token.trim()}` },
    body: JSON.stringify(input),
    signal,
  });
  const text = await r.text();
  if (r.ok) return JSON.parse(text) as Hotel[];
  if (r.status === 401)
    throw new Error("Apify did not accept the API token. Check it in the preferences of this extension.");
  let message = text.slice(0, 200);
  try {
    message = JSON.parse(text).error.message;
  } catch {
    // not JSON: the text itself is shown
  }
  // 402 is not only used-up credit: Apify also returns it for plan limits (memory, concurrent runs)
  // and locked datasets, so its own message is shown.
  if (r.status === 402) throw new Error(`Apify could not run the search (HTTP 402): ${message}`);
  throw new Error(`Apify HTTP ${r.status}: ${message}`);
}

const stay = (s: Search) => ({
  checkInDate: s.checkIn,
  nights: s.nights,
  adults: s.adults,
  currency: s.currency,
});

export function searchHotels(s: Search, token: string, signal?: AbortSignal): Promise<Hotel[]> {
  return run({ locations: [s.place], ...stay(s), maxHotelsPerLocation: s.maxHotels }, token, signal);
}

export async function compareSites(hotelId: string, s: Search, token: string, signal?: AbortSignal): Promise<Offer[]> {
  const [hotel] = await run(
    { locations: [], hotels: [hotelId], ...stay(s), includeBookingPrices: true },
    token,
    signal,
  );
  return [...(hotel?.bookingPrices ?? [])].sort((a, b) => (a.totalPrice ?? Infinity) - (b.totalPrice ?? Infinity));
}

export function sortHotels(hotels: Hotel[], order: SortOrder): Hotel[] {
  if (order === "price") return [...hotels].sort((a, b) => (a.totalPrice ?? Infinity) - (b.totalPrice ?? Infinity));
  if (order === "rating") return [...hotels].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  return hotels;
}

/** The day the user picked, in the user's own time zone (toISOString would move it to UTC). */
export function isoDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const nightsText = (n: number) => (n === 1 ? "1 night" : `${n} nights`);

export function ratingText(h: Hotel): string | undefined {
  if (!h.rating) return undefined;
  return h.rating.toFixed(1) + (h.reviewCount ? ` (${h.reviewCount.toLocaleString("en-US")})` : "");
}

/** Google's own price text. When only the amount came, it is written in the currency of the search: cents only when there are some. */
export function priceText(display: string | null, amount: number | null, currency: string): string | undefined {
  if (display) return display;
  if (amount == null) return undefined;
  return amount.toLocaleString("en-US", { style: "currency", currency, trailingZeroDisplay: "stripIfInteger" });
}

export function summary(h: Hotel, s: Search): string {
  const night = priceText(h.pricePerNightDisplay, h.pricePerNight, s.currency);
  const total = priceText(h.totalPriceDisplay, h.totalPrice, s.currency);
  const price = [night && `${night} per night`, total && `${total} for ${nightsText(s.nights)}`];
  return [h.name, h.hotelClass, ratingText(h), ...price, `check-in ${s.checkIn}`, h.googleHotelsUrl]
    .filter(Boolean)
    .join(", ");
}
