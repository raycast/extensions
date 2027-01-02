import { environment, getPreferenceValues } from "@raycast/api";

// `npm run dev` works on a sandbox account, so that trying things out never changes real invoices.
export const ApiBaseUrl = environment.isDevelopment
  ? "https://api.sandbox-infakt.pl/api/v3"
  : "https://api.infakt.pl/api/v3";

export const ApiPaths = {
  invoices: "/invoices.json",
  clients: "/clients.json",
  countries: "/countries.json",
  products: "/products.json",
  vat_rates: "/vat_rates.json",
  bank_accounts: "/bank_accounts.json",
  costs: "/documents/costs.json",
  vat_exemptions: "/vat_exemptions.json",
  vat_exemptions_selected: "/vat_exemptions/selected.json",
};

const { xApiKey } = getPreferenceValues<Preferences>();

export const ApiKeyHeader = { "X-inFakt-ApiKey": xApiKey };

export const ApiHeaders = {
  ...ApiKeyHeader,
  "Content-Type": "application/json",
};
