import { getPreferenceValues } from "@raycast/api";

export const API_BASE = "https://www.balticfirms.eu/api/v1";
export const DEVELOPERS_URL = "https://www.balticfirms.eu/en/developers";

export type Country = "lt" | "lv" | "ee";

export const COUNTRY_NAMES: Record<Country, string> = {
  lt: "Lithuania",
  lv: "Latvia",
  ee: "Estonia",
};

export type Company = {
  id: string;
  country: Country;
  name: string;
  status: string;
  status_code?: string | null;
  legal_form_label?: string | null;
  founded?: string | null;
  inactive_date?: string | null;
  address?: string | null;
  city?: string | null;
  region?: string | null;
  vat_codes?: string[];
  lei?: string | null;
  industry?: string | null;
  primary_nace?: string | null;
  employees?: number | null;
  employees_period?: string | null;
  financials?: {
    revenue?: number | null;
    profit?: number | null;
    year?: string | null;
  } | null;
  share_capital?: { amount_eur?: number | null } | null;
  contacts?: { websites?: string[] } | null;
  data_changed_on?: string | null;
  url?: string | null;
};

export type CompanyList = {
  count: number;
  total_count: number;
  data: Company[];
};

type Problem = { detail?: string; title?: string; code?: string };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function get<T>(
  path: string,
  params: Record<string, string | undefined> = {},
): Promise<T> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const qs = query.toString();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) headers["X-API-Key"] = apiKey.trim();
  const response = await fetch(`${API_BASE}${path}${qs ? `?${qs}` : ""}`, {
    headers,
  });
  if (!response.ok) {
    let problem: Problem = {};
    try {
      problem = (await response.json()) as Problem;
    } catch {
      // not JSON
    }
    let message =
      problem.detail || problem.title || `Request failed (${response.status})`;
    if (response.status === 429 && !apiKey) {
      message = `Daily limit without a key reached. Add a free API key from ${DEVELOPERS_URL} in the extension preferences.`;
    } else if (response.status === 404) {
      message = "No company with this registration code.";
    }
    throw new ApiError(message, response.status);
  }
  return (await response.json()) as T;
}

export function searchCompanies(
  query: string,
  country?: Country | "all",
  limit = 20,
) {
  return get<CompanyList>("/companies", {
    q: query.trim().slice(0, 200),
    country: country && country !== "all" ? country : undefined,
    limit: String(Math.min(Math.max(Math.trunc(limit), 1), 50)),
  });
}

export function getCompany(country: Country, registrationCode: string) {
  return get<Company>(
    `/companies/${encodeURIComponent(country)}/${encodeURIComponent(registrationCode.trim())}`,
  );
}

export function companyPageUrl(company: Company) {
  return (
    company.url ||
    `https://www.balticfirms.eu/en/company/${company.country}/${company.id}`
  );
}

export function formatEur(value: number | null | undefined) {
  if (value === null || value === undefined) return undefined;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function summarize(company: Company) {
  const f = company.financials ?? {};
  return {
    country: company.country,
    registration_code: company.id,
    name: company.name,
    status: company.status_code || company.status,
    legal_form: company.legal_form_label ?? null,
    founded: company.founded ?? null,
    closed_on: company.inactive_date ?? null,
    address: company.address ?? null,
    vat_codes: company.vat_codes ?? [],
    lei: company.lei ?? null,
    industry: company.industry ?? null,
    nace_code: company.primary_nace ?? null,
    employees: company.employees ?? null,
    employees_period: company.employees_period ?? null,
    revenue_eur: f.revenue ?? null,
    profit_eur: f.profit ?? null,
    financial_year: f.year ?? null,
    share_capital_eur: company.share_capital?.amount_eur ?? null,
    websites: company.contacts?.websites ?? [],
    url: companyPageUrl(company),
  };
}
