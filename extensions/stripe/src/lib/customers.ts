import type Stripe from "stripe";

/**
 * Helpers for Stripe's expandable `customer` field, which can be an id, a Customer or a DeletedCustomer.
 * No Raycast imports: unit tested in customers.test.ts.
 */

export type CustomerField = string | Stripe.Customer | Stripe.DeletedCustomer | null | undefined;

/** True when `customer` is an expanded, non-deleted Customer object. */
export const isExpandedCustomer = (customer: CustomerField): customer is Stripe.Customer =>
  typeof customer === "object" && customer !== null && !("deleted" in customer && customer.deleted);

/** True when `customer` is a DeletedCustomer object. */
export const isDeletedCustomer = (customer: CustomerField): customer is Stripe.DeletedCustomer =>
  typeof customer === "object" && customer !== null && "deleted" in customer && customer.deleted === true;

/** Customer id whatever the field's shape, or null. */
export const getCustomerId = (customer: CustomerField): string | null => {
  if (!customer) return null;
  return typeof customer === "string" ? customer : customer.id;
};

/** Email, else name, else id, for display. `fallback` when there is no customer at all. */
export const getCustomerLabel = (customer: CustomerField, fallback = "Unknown Customer"): string => {
  if (isExpandedCustomer(customer)) return customer.email || customer.name || customer.id;
  if (isDeletedCustomer(customer)) return `${customer.id} (deleted)`;
  return getCustomerId(customer) ?? fallback;
};

/** Stripe's customer search rejects very short queries, so shorter input lists customers instead. */
export const MIN_CUSTOMER_SEARCH_LENGTH = 3;

/**
 * Turns search bar text into a Stripe customer search query, or null when the customer list should be shown
 * instead (empty or shorter than `MIN_CUSTOMER_SEARCH_LENGTH`). A "mailto:" prefix is dropped. Text with a
 * field (e.g. `name:"Jane"`) is passed through; anything else searches by email, with quotes escaped.
 */
export const buildCustomerSearchQuery = (input: string): string | null => {
  const clean = input
    .trim()
    .replace(/^mailto:/i, "")
    .trim();
  if (clean.length < MIN_CUSTOMER_SEARCH_LENGTH) return null;
  return clean.includes(":") ? clean : `email~"${clean.replace(/["\\]/g, "\\$&")}"`;
};
