import assert from "node:assert/strict";
import { test } from "node:test";

import type { ClientFormValues } from "@/types/client";
import { buildClient, clientFieldError, clientFields, initialClientValues, uniqueCountries } from "@/utils/clientForm";

const company = {
  id: 5,
  business_activity_kind: "other_business" as const,
  company_name: "Sklep X",
  first_name: null,
  last_name: null,
  nip: "3764808396",
  street: "Białobrzeska",
  street_number: "25",
  flat_number: null,
  city: "Warszawa",
  country: "PL",
  postal_code: "02-379",
  email: null,
  phone_number: null,
  days_to_payment: "",
  payment_method: "" as const,
  invoice_note: "",
};
const person = {
  ...company,
  business_activity_kind: "private_person" as const,
  company_name: null,
  first_name: "Anna",
  last_name: "Nowak",
  nip: null,
};

const edited = (client: typeof company | typeof person, change: Partial<ClientFormValues>) => ({
  ...initialClientValues({ client }),
  ...change,
});

const created = (change: Partial<ClientFormValues>) => ({ ...initialClientValues(), ...change });

test("a new client is sent with the filled in fields only", () => {
  const values = created({ company_name: " Sklep X ", nip: "376-480-83-96", city: "Warszawa", days_to_payment: "14" });

  assert.deepEqual(buildClient(values), {
    business_activity_kind: "other_business",
    company_name: "Sklep X",
    nip: "3764808396",
    city: "Warszawa",
    country: "PL",
    days_to_payment: "14",
  });
});

test("a tax number from abroad is sent as typed", () => {
  const values = created({ company_name: "Kft", nip: "HU 8977521853", city: "Pécs", country: "HU" });
  assert.equal(buildClient(values).nip, "HU 8977521853");
});

test("an update sends only what has changed, and an emptied field as empty", () => {
  const client = { ...company, days_to_payment: "7" };

  assert.deepEqual(buildClient(edited(client, {}), client), {});
  assert.deepEqual(buildClient(edited(client, { days_to_payment: "", city: "Kraków" }), client), {
    city: "Kraków",
    days_to_payment: "",
  });
});

test("changing a company to a private person clears the company's details", () => {
  // The form does not submit the fields it has hidden.
  const { company_name, nip, ...visible } = edited(company, {
    business_activity_kind: "private_person",
    first_name: "Anna",
    last_name: "Nowak",
  });

  assert.deepEqual([company_name, nip], ["Sklep X", "3764808396"]);
  assert.deepEqual(buildClient(visible, company), {
    business_activity_kind: "private_person",
    company_name: "",
    first_name: "Anna",
    last_name: "Nowak",
    nip: "",
  });
});

test("details that the kind of client hides stay unless the kind changes", () => {
  const client = { ...person, nip: "3764808396" };
  const { company_name, nip, ...visible } = edited(client, { city: "Kraków" });

  assert.deepEqual([company_name, nip], ["", "3764808396"]);
  assert.deepEqual(buildClient(visible, client), { city: "Kraków" });
});

test("the kind of client decides which names it has", () => {
  assert.deepEqual(clientFields("private_person"), ["first_name", "last_name"]);
  assert.deepEqual(clientFields("other_business"), ["company_name", "nip"]);
  assert.deepEqual(clientFields("self_employed"), ["company_name", "first_name", "last_name", "nip"]);
  // An older client may have no kind.
  assert.deepEqual(clientFields(""), ["company_name", "first_name", "last_name", "nip"]);
});

test("a new client needs the fields of its kind and a city", () => {
  const missing = (values: ClientFormValues) =>
    (Object.keys(values) as (keyof ClientFormValues)[]).filter((field) => clientFieldError(field, values));

  assert.deepEqual(missing(created({})), ["company_name", "nip", "city"]);
  assert.deepEqual(missing(created({ business_activity_kind: "private_person" })), ["first_name", "last_name", "city"]);
  assert.deepEqual(missing(created({ business_activity_kind: "self_employed" })), [
    "company_name",
    "first_name",
    "last_name",
    "nip",
    "city",
  ]);
});

test("formats are checked, the Polish ones only for Poland", () => {
  const error = (field: keyof ClientFormValues, value: string, country = "PL") =>
    clientFieldError(field, created({ [field]: value, country }));

  assert.equal(error("nip", "376-480-83-96"), undefined);
  assert.equal(error("nip", "PL3764808396"), undefined);
  assert.match(error("nip", "3764808397") ?? "", /NIP/);
  assert.match(error("nip", "123") ?? "", /NIP/);
  assert.equal(error("nip", "HU8977521853", "HU"), undefined);

  assert.equal(error("postal_code", "02-379"), undefined);
  assert.match(error("postal_code", "02379") ?? "", /00-000/);
  assert.equal(error("postal_code", "10115", "DE"), undefined);

  assert.equal(error("email", "a@b.pl"), undefined);
  assert.ok(error("email", "a@b"));
  assert.equal(error("days_to_payment", " 0 "), undefined);
  assert.ok(error("days_to_payment", "1.5"));
  assert.ok(error("days_to_payment", "-3"));
});

test("an old value that breaks the rules does not block changing something else", () => {
  const client = { ...company, city: null, postal_code: "02379" };

  const values = edited(client as unknown as typeof company, { days_to_payment: "14" });
  assert.equal(clientFieldError("city", values, client), undefined);
  assert.equal(clientFieldError("postal_code", values, client), undefined);
  assert.ok(clientFieldError("postal_code", { ...values, postal_code: "0237" }, client));

  // A new kind or country brings its own rules.
  assert.ok(clientFieldError("last_name", { ...values, business_activity_kind: "self_employed" }, client));
  const foreign = { ...client, country: "DE", postal_code: "10115" };
  const moved = edited(foreign as unknown as typeof company, { country: "PL" });
  assert.ok(clientFieldError("postal_code", moved, foreign));
});

test("a draft is restored", () => {
  const values = initialClientValues({ draft: { company_name: "Sklep", country: "DE", nip: null } });
  assert.deepEqual([values.company_name, values.country, values.nip], ["Sklep", "DE", ""]);
  assert.equal(values.business_activity_kind, "other_business");
});

test("countries are sorted by their English names, one for each code", () => {
  const countries = [
    { alpha_2: "DE", english_name: "Germany" },
    { alpha_2: "NC", english_name: "New Caledonia" },
    { alpha_2: "NC", english_name: "Nowhere" },
    { alpha_2: "AT", english_name: "Austria" },
  ];

  assert.deepEqual(
    uniqueCountries(countries).map(({ english_name }) => english_name),
    ["Austria", "Germany", "New Caledonia"],
  );
});
