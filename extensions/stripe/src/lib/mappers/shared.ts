import type Stripe from "stripe";

/**
 * Small helpers shared by the view-model mappers. No Raycast imports, so everything here is unit tested.
 */

/** Turns an API identifier into Title Case words, e.g. "requires_payment_method" -> "Requires Payment Method". */
export const humanize = (value: string): string =>
  value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");

/** Id of an expandable field, which is either an id string or the expanded object. Empty string when absent. */
export const getStripeId = (field: string | { id: string } | null | undefined): string => {
  if (!field) return "";
  return typeof field === "string" ? field : field.id;
};

/** Single-line address, e.g. "1 Main St, Springfield, IL, 62701, US". Empty string when absent. */
export const formatAddress = (address: Stripe.Address | null | undefined): string => {
  if (!address) return "";
  return [address.line1, address.city, address.state, address.postal_code, address.country].filter(Boolean).join(", ");
};

/** Narrows unknown API data to a plain object so its fields can be read with `typeof` checks. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Metadata entries with string values, in insertion order. */
export const metadataEntries = (metadata: unknown): Array<[string, string]> => {
  if (!isRecord(metadata)) return [];
  return Object.entries(metadata).flatMap(([key, value]): Array<[string, string]> =>
    typeof value === "string" ? [[key, value]] : [],
  );
};
