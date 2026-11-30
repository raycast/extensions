import { getPreferenceValues } from "@raycast/api";

/** Slashtype's website: the library lives there, and every request of this extension goes there and nowhere else. */
export const SITE = "https://slashtype.founden.co";

/** A page of the website, tagged so Slashtype can tell which visits came from this extension. */
export function siteLink(path: string): string {
  return `${SITE}${path}${path.includes("?") ? "&" : "?"}utm_source=raycast`;
}

export const KEYS_PAGE = siteLink("/app/keys?app=raycast");
export const LIBRARY_PAGE = siteLink("/app");
export const PLAN_PAGE = siteLink("/app/plan");

/** The one command that installs Slashtype on a Mac, so the snippets type in every app there. */
export const INSTALL_COMMAND = `curl -fsSL ${SITE}/install/raycast | sh`;

export type Snippet = { keyword: string; name: string; text: string; uses: number; updated_at: string };

export type ImportResult = {
  source: string;
  found: number;
  added: number;
  existing: number;
  leftOut: number;
  noKeyword: number;
  duplicates: number;
  invalid: number;
  placeholders: number;
  note: string | null;
};

export class SlashtypeError extends Error {
  constructor(
    message: string,
    readonly reason: string | undefined,
    readonly status: number,
    readonly upgrade?: string,
  ) {
    super(message);
  }

  /** The key is missing, mistyped or turned off. */
  get badKey(): boolean {
    return this.status === 401;
  }
}

/** One request to the library's API, with the key from the extension's preferences. */
export async function slashtype<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  const { apiKey } = getPreferenceValues<Preferences>();
  let response: Response;
  try {
    response = await fetch(`${SITE}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        Accept: "application/json",
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new SlashtypeError("Slashtype could not be reached. Check your connection and try again.", "offline", 0);
  }
  const data = (await response.json().catch(() => null)) as {
    error?: string;
    reason?: string;
    upgrade?: string;
  } | null;
  if (!response.ok) {
    throw new SlashtypeError(
      data?.error ?? `Slashtype answered ${response.status}.`,
      data?.reason,
      response.status,
      data?.upgrade,
    );
  }
  return data as T;
}

/** A Markdown code block that holds `text` exactly, whatever backticks it contains. */
export function asCodeBlock(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}\n${text}\n${fence}`;
}
