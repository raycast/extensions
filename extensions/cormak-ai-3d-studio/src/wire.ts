export const apiBase = "https://mcp.cormak.app/mcp/raycast";
export const clientId = "f4ced187-6049-4d34-93d5-89e6f72d7e94";
export const scope = "account:read raycast:use";

export function cormakLink(path: string) {
  const url = new URL(path, "https://app.cormak.app");
  url.searchParams.set("utm_source", "raycast");
  url.searchParams.set("utm_medium", "extension");
  url.searchParams.set("utm_campaign", "cormak_ai_3d_studio");
  return url.href;
}

export type InputMode = "reference" | "multi" | "text";
export type ImageInput = { mime_type: string; data: string };
export type Input = {
  prompt: string;
  image?: ImageInput;
  additional_images?: ImageInput[];
};
export type Preset = {
  id: string;
  kind: "model3d";
  options: { label: string; input: InputMode };
};
export type Account = {
  user_id: string;
  display_name: string | null;
  plan: string;
  credits: number;
  purchased_credits: number;
  consent: boolean;
};
export type Quote = {
  price_id: string;
  credits: number;
  version: string;
  ticket: string;
  expires_at: string;
  funded: boolean;
  review_runs_remaining?: number;
};
export type Job = {
  id: string;
  price_id: string;
  state:
    "queued" | "starting" | "running" | "completed" | "failed" | "cancelled";
  credits_quoted: number;
  credits_charged: number;
  created_at: string;
  finished_at: string | null;
  progress: number | null;
  has_preview: boolean;
  content_type: string | null;
};
export const activeJob = (job: Job) =>
  ["queued", "starting", "running"].includes(job.state);

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiBase + path, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(40_000),
    headers: { Accept: "application/json", ...init?.headers },
  });
  const body = (await response.json().catch(() => null)) as
    (T & { error?: string }) | null;
  if (!response.ok || !body)
    throw new ApiError(response.status, body?.error || "service_unavailable");
  return body;
}

const errors: Record<string, string> = {
  ai_consent_required: "Review AI data processing in Cormak, then refresh.",
  insufficient_purchased_credits:
    "This preset requires more verified purchased AI credits.",
  pricing_unavailable:
    "This preset is currently unavailable. Refresh to check for updates.",
  quote_changed:
    "The price expired or changed. Review a fresh quote before starting.",
  rate_limit_reached: "Too many requests. Try again in a minute.",
  generation_limit_reached:
    "Your generation limit was reached. Check your jobs or your connection limit in Cormak.",
  spend_limit: "Generation capacity has been reached. Try again later.",
  already_submitted: "This model is already processing.",
  invalid_reference:
    "Choose valid PNG, JPEG, or WebP images within the size limit.",
  invalid_prompt: "Enter a description of up to 800 characters.",
  content_blocked: "Cormak could not accept this description.",
  job_not_found: "This job could not be found.",
  idempotency_conflict:
    "This request was already submitted with different data. Check My 3D Models.",
};

export function message(error: unknown) {
  if (error instanceof ApiError)
    return (
      errors[error.code] ?? "Cormak could not complete the request. Try again."
    );
  if (error instanceof InputError) return error.message;
  return "The request could not be completed. Check your connection and try again.";
}

export class InputError extends Error {}
