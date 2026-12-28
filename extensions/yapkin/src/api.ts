import { getPreferenceValues } from "@raycast/api";

const BASE_URL = "https://api.yapkin.app/v1";

export type Flashcard = {
  id: string;
  text: string;
  meaning: string;
  source: string;
  strength: number;
  favorite: boolean;
  known: boolean;
  dueAt: number | null;
  createdAt: number;
  example?: string | null;
  sourceUrl?: string | null;
};

export class YapkinError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

export async function yapkin<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const response = await fetch(`${BASE_URL}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
  if (!response.ok) {
    const message =
      data.error?.message ??
      (response.status === 401
        ? "Check your API key in the extension preferences."
        : `Request failed (${response.status})`);
    throw new YapkinError(message, response.status, data.error?.code);
  }
  return data as T;
}

export function strengthLabel(strength: number, known: boolean): string {
  if (known) return "Known";
  return ["New", "Learning", "Good", "Strong"][Math.max(0, Math.min(3, strength))];
}
