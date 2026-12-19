import { getPreferenceValues } from "@raycast/api";

export const API_BASE = "https://api.worklittle.com";
export const API_KEYS_URL = "https://worklittle.com/business/api-keys";

export type WorkplaceType = "remote" | "hybrid" | "on_site";

export interface Salary {
  min: number | null;
  max: number | null;
  currency: string;
  period: string;
  display: string;
}

export interface Company {
  name: string;
  slug: string | null;
  logo_url: string | null;
  website_url?: string | null;
}

export interface Job {
  id: string;
  title: string;
  company: Company;
  posted_at: string;
  apply_url: string;
  locations: string[] | null;
  employment_type: string | null;
  workplace_type: WorkplaceType | null;
  seniority_level: string | null;
  salary: Salary | null;
  visa_sponsorship?: string | null;
  closed_at?: string | null;
}

export interface JobDetail extends Job {
  job_summary: string | null;
  description_text?: string | null;
  experience_years_min: number | null;
  keywords?: string[];
  closes_at?: string | null;
}

export interface SearchResponse {
  data: Job[];
  meta: { limit: number; next_cursor: string | null; total: number | null };
}

interface ErrorBody {
  error?: { code?: string; message?: string };
}

export function authHeaders(): Record<string, string> {
  const { apiKey } = getPreferenceValues<Preferences>();
  return { Authorization: `Bearer ${apiKey.trim()}`, Accept: "application/json" };
}

export class WorklittleError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "WorklittleError";
  }
}

// Surface the API's own error message (it already says what to fix) instead of a bare status code.
export async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const err = (body as ErrorBody | null)?.error;
    const message =
      response.status === 401
        ? "Your Worklittle API key is missing or invalid. Update it in the extension preferences."
        : err?.message || `Worklittle returned HTTP ${response.status}`;
    throw new WorklittleError(message, response.status, err?.code);
  }
  return body as T;
}

export function jobLocation(job: Job): string | undefined {
  const first = job.locations?.[0];
  if (job.workplace_type === "remote" && (!first || !/remote/i.test(first))) {
    return first ? `Remote (${first})` : "Remote";
  }
  if (!first) return undefined;
  const extra = (job.locations?.length ?? 0) - 1;
  return extra > 0 ? `${first} +${extra}` : first;
}

const LABELS: Record<string, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  on_site: "On-site",
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
  internship: "Internship",
  temporary: "Temporary",
  new_grad: "New grad",
  entry: "Entry level",
  mid: "Mid level",
  senior: "Senior",
  staff: "Staff",
  manager: "Manager",
  director: "Director",
  executive: "Executive",
};

export function label(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  return LABELS[value] ?? value;
}
