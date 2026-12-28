import { Country, searchCompanies, summarize } from "../api";

type Input = {
  /** Company name, registration code or VAT code, e.g. "Telia" or "EE100070008". */
  query: string;
  /** Country to search: "lt" (Lithuania), "lv" (Latvia), "ee" (Estonia) or "all" (default). */
  country?: Country | "all";
  /** How many companies to return, 1 to 50. Default 10. */
  limit?: number;
};

/** Search the Lithuanian, Latvian and Estonian company registers. Returns the matching companies with their country and registration code, status, address, industry, employees and latest revenue. */
export default async function tool(input: Input) {
  const result = await searchCompanies(
    input.query,
    input.country ?? "all",
    input.limit ?? 10,
  );
  return {
    total: result.total_count,
    returned: result.data.length,
    companies: result.data.map(summarize),
  };
}
