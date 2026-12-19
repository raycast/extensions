import { getPreferenceValues } from "@raycast/api";

const BASE_URL = "https://api.supabird.io/v1";

export class SupaBirdError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type Social = {
  network: string;
  account_id: string;
  username: string;
  name: string;
  needs_reconnect: boolean;
  on_for_new_posts: boolean;
  api_can_post: boolean;
};

export type SocialSet = {
  id: string;
  name: string;
  is_default: boolean;
  can_post: boolean;
  status: string;
  paused_reason: string | null;
  x_username: string | null;
  socials: Social[];
};

export type ScheduledPost = {
  id: string;
  text: string;
  status: string;
  kind: "post" | "repost";
  scheduled_at: string;
  created_at: string;
  social_set: { id: string; name: string } | null;
  networks: string[];
  media_count: number;
  thread_part_count?: number;
};

export type Job<T> = {
  id: string;
  status: "running" | "completed" | "failed";
  http_status?: number;
  result?: T;
  error?: string;
  posts?: { id: string; content: string }[];
};

export const NETWORK_LABELS: Record<string, string> = {
  x: "X",
  linkedin: "LinkedIn",
  threads: "Threads",
  bluesky: "Bluesky",
  instagram: "Instagram",
  tiktok: "TikTok",
};

export async function api<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  options: { query?: Record<string, string | number | undefined>; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const url = new URL(BASE_URL + path);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }

  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      "Content-Type": "application/json",
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  const text = await response.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }

  if (!response.ok) {
    const body = data as { error?: string; message?: string };
    const code = body.error ?? "error";
    let message = body.message ?? `SupaBird returned ${response.status}`;
    if (response.status === 401) message = "This API key is not valid. Check it in the extension preferences.";
    if (response.status === 402) message = "SupaBird Pro or a trial is needed to use the API.";
    if (response.status === 429) {
      message = `Too many requests. Try again in ${response.headers.get("Retry-After") ?? "a few"} seconds.`;
    }
    throw new SupaBirdError(response.status, code, message);
  }

  return { status: response.status, data: data as T };
}

export async function listSocialSets(): Promise<SocialSet[]> {
  const { data } = await api<{ data: SocialSet[] }>("GET", "/social-sets");
  return data.data;
}

export async function waitForJob<T>(jobId: string, timeoutMs: number): Promise<Job<T>> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const { data } = await api<Job<T>>("GET", `/jobs/${jobId}`);
    if (data.status !== "running") return data;
  }
  throw new Error("This is taking longer than expected. Check SupaBird in a minute.");
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
