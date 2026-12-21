import type { ClientFormValues, ClientObject } from "@/types/client";
import type { CountryObject } from "@/types/country";
import { readPaymentTerm } from "@/utils/invoiceForm";

type Field = keyof ClientFormValues;
type Details = Partial<ClientObject>;

const IDENTITY_FIELDS = ["company_name", "first_name", "last_name", "nip"] as const;

const FIELDS_OF_KIND: Record<string, readonly Field[]> = {
  other_business: ["company_name", "nip"],
  self_employed: IDENTITY_FIELDS,
  private_person: ["first_name", "last_name"],
};

/** The names and numbers that identify a client of this kind. */
export function clientFields(kind: string) {
  return FIELDS_OF_KIND[kind] ?? IDENTITY_FIELDS;
}

const isIdentityField = (field: Field) => (IDENTITY_FIELDS as readonly Field[]).includes(field);

const isShown = (field: Field, kind: string) => !isIdentityField(field) || clientFields(kind).includes(field);

type InitialValuesOptions = {
  /** The client to edit. */
  client?: Details;
  draft?: Record<string, unknown>;
};

export function initialClientValues({ client, draft }: InitialValuesOptions = {}) {
  const values = {
    business_activity_kind: client ? (client.business_activity_kind ?? "") : "other_business",
    company_name: client?.company_name ?? "",
    first_name: client?.first_name ?? "",
    last_name: client?.last_name ?? "",
    nip: client?.nip ?? "",
    email: client?.email ?? "",
    phone_number: client?.phone_number ?? "",
    street: client?.street ?? "",
    street_number: client?.street_number ?? "",
    flat_number: client?.flat_number ?? "",
    postal_code: client?.postal_code ?? "",
    city: client?.city ?? "",
    country: client ? (client.country ?? "") : "PL",
    days_to_payment: client?.days_to_payment ?? "",
    payment_method: client?.payment_method ?? "",
    invoice_note: client?.invoice_note ?? "",
  } satisfies ClientFormValues;
  if (!draft) return values;

  const restored = Object.entries(values).map(([field, value]) => [
    field,
    field in draft ? String(draft[field] ?? "") : value,
  ]);
  return Object.fromEntries(restored) as typeof values;
}

const readNip = (nip: string) => nip.replace(/[\s-]/g, "").replace(/^PL/i, "");

const NIP_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7];

function isPolishNip(nip: string) {
  const digits = readNip(nip);
  if (!/^\d{10}$/.test(digits)) return false;

  const sum = NIP_WEIGHTS.reduce((total, weight, index) => total + weight * Number(digits[index]), 0);
  return sum % 11 === Number(digits[9]);
}

const REQUIRED: Partial<Record<Field, string>> = {
  company_name: "Company name is required",
  first_name: "First name is required",
  last_name: "Last name is required",
  nip: "Tax number is required",
  city: "City is required",
  country: "Country is required",
};

/**
 * What is wrong with a field, if anything. When editing, a value that inFakt already has is accepted
 * as it is, so that an incomplete client does not block changing something else.
 */
export function clientFieldError(field: Field, values: ClientFormValues, client?: Details) {
  const kind = values.business_activity_kind;
  if (!isShown(field, kind)) return;

  const isChanged = (name: Field, saved: ClientFormValues) => (values[name] ?? "") !== saved[name];
  if (client) {
    const saved = initialClientValues({ client });
    const relevant: Field[] = [field, "business_activity_kind", "country"];
    if (!relevant.some((name) => isChanged(name, saved))) return;
  }

  const value = values[field]?.trim() ?? "";
  // A client without a kind shows every name, though it needs only some of them.
  if (!value) return kind === "" && isIdentityField(field) ? undefined : REQUIRED[field];

  const isPolish = values.country === "PL";
  switch (field) {
    case "nip":
      return isPolish && !isPolishNip(value) ? "Enter a valid NIP, e.g. 1176224556" : undefined;
    case "postal_code":
      return isPolish && !/^\d{2}-\d{3}$/.test(value) ? "Enter it as 00-000" : undefined;
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? undefined : "Enter a valid email address";
    case "days_to_payment":
      return readPaymentTerm(value) === null ? "Enter a whole number of days" : undefined;
  }
}

/**
 * Turns the form into what inFakt expects. An update has only the changed fields, so everything
 * else about the client, also what the form does not show, stays as it is.
 */
export function buildClient(values: ClientFormValues, client?: Details): Partial<ClientFormValues> {
  const kind = values.business_activity_kind;
  const saved = initialClientValues({ client });
  const isNewKind = kind !== saved.business_activity_kind;

  const entries = (Object.keys(saved) as Field[]).flatMap((field) => {
    // Otherwise a company changed to a private person would keep the company's name on invoices.
    if (!isShown(field, kind)) return client && isNewKind && saved[field] ? [[field, ""]] : [];

    const value = values[field] ?? "";
    if (client ? value === saved[field] : !value.trim()) return [];
    return [[field, field === "nip" && values.country === "PL" ? readNip(value) : value.trim()]];
  });
  return Object.fromEntries(entries);
}

/** Countries to choose from. inFakt repeats some codes, and a client is saved only with the code. */
export function uniqueCountries<T extends Pick<CountryObject, "alpha_2" | "english_name">>(countries: T[]) {
  return (
    countries
      .filter(({ alpha_2 }, index) => countries.findIndex((country) => country.alpha_2 === alpha_2) === index)
      // inFakt sorts them by their Polish names.
      .sort((a, b) => a.english_name.localeCompare(b.english_name))
  );
}
