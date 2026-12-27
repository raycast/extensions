import { getPreferenceValues, LocalStorage } from "@raycast/api";

/** Slashtype's website: the library lives there, and every request of this extension goes there and nowhere else. */
export const SITE = "https://slashtype.co";

/** A page of the website, tagged so Slashtype can tell which visits came from this extension. */
export function siteLink(path: string): string {
  return `${SITE}${path}${path.includes("?") ? "&" : "?"}utm_source=raycast`;
}

export const KEYS_PAGE = siteLink("/app/keys?app=raycast");
export const LIBRARY_PAGE = siteLink("/app");
export const PLAN_PAGE = siteLink("/app/plan");
// The browser opens a fixed page. No file names, contents or pairing details are passed.
export const CHECK_EXPORT_PAGE = siteLink("/raycast-snippets?utm_medium=extension") + "#check-snippets";
export const MERGE_EXPORTS_PAGE = siteLink("/merge-snippets?utm_medium=extension&utm_campaign=two-macs");

/** Whether Raycast is running on Windows (Raycast supports both macOS and Windows). */
export const IS_WINDOWS = process.platform === "win32";

/** The one command that installs Slashtype on a Mac, so the snippets type in every app there. */
export const INSTALL_COMMAND = `curl -fsSL ${SITE}/install/raycast | sh`;

/** Slashtype for Mac as a download (a disk image, notarized by Apple), for people who would rather not use Terminal. */
export const MAC_DOWNLOAD = siteLink("/download/Slashtype.dmg");

/** Slashtype for Windows page, where Windows Raycast users can download the native Windows app. */
export const WINDOWS_DOWNLOAD = siteLink("/windows");

/** Raycast's own Export Snippets command (the built-in extension "Snippets"). */
export const EXPORT_SNIPPETS_COMMAND = "raycast://extensions/raycast/snippets/export-snippets";

export const DESKTOP_DOWNLOAD = IS_WINDOWS ? WINDOWS_DOWNLOAD : MAC_DOWNLOAD;
export const DESKTOP_DOWNLOAD_TITLE = IS_WINDOWS ? "Download Slashtype for Windows" : "Download Slashtype for Mac";

/** Where the key that connecting in the browser made is kept (Raycast's own storage for this extension). */
const STORED_KEY = "slashtype-key";
/** Pending browser-pairing session kept across Raycast window dismissals while the person signs up in their browser. */
const PENDING_PAIRING = "slashtype-pending-pairing";
/** Slashtype holds a connection approved in the browser for a day; slashtype.co itself says when a code has ended. */
const PAIRING_TTL_MS = 24 * 60 * 60 * 1000;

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

  /** No key yet: this Raycast was never connected to a library. */
  get notConnected(): boolean {
    return this.reason === "not_connected";
  }
}

/** The key typed in the extension's preferences, if any. */
export function typedKey(): string {
  return (getPreferenceValues<Preferences>().apiKey ?? "").trim();
}

/** The key the extension opens the library with: the one typed in its preferences, else the one connecting made. */
export async function currentKey(): Promise<string | undefined> {
  return typedKey() || (await LocalStorage.getItem<string>(STORED_KEY)) || undefined;
}

export type Pairing = { code: string; secret: string; url: string; startedAt?: number };

/** Loads an unexpired in-progress pairing so reopening Raycast after browser sign-up claims its key directly. */
export async function loadPendingPairing(): Promise<Pairing | null> {
  const raw = await LocalStorage.getItem<string>(PENDING_PAIRING);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Pairing>;
    const startedAt = typeof parsed.startedAt === "number" ? parsed.startedAt : 0;
    if (!parsed.code || !parsed.secret || !parsed.url || Date.now() - startedAt > PAIRING_TTL_MS) {
      await LocalStorage.removeItem(PENDING_PAIRING);
      return null;
    }
    return { code: parsed.code, secret: parsed.secret, url: parsed.url, startedAt };
  } catch {
    await LocalStorage.removeItem(PENDING_PAIRING);
    return null;
  }
}

/** Saves an in-progress pairing in Raycast LocalStorage so opening the browser does not discard its secret. */
export async function savePendingPairing(pairing: Pairing): Promise<void> {
  await LocalStorage.setItem(
    PENDING_PAIRING,
    JSON.stringify({ ...pairing, startedAt: pairing.startedAt ?? Date.now() }),
  );
}

/** Removes any stored in-progress pairing once claimed, expired, or replaced. */
export async function clearPendingPairing(): Promise<void> {
  await LocalStorage.removeItem(PENDING_PAIRING);
}

/** Starts connecting in the browser: the website gives a code to show and the page where the person approves it. */
export async function startPairing(): Promise<Pairing> {
  let response: Response;
  try {
    response = await fetch(`${SITE}/api/apps/pair`, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({ app: "raycast", from: "raycast" }),
    });
  } catch {
    throw new SlashtypeError("Slashtype could not be reached. Check your connection and try again.", "offline", 0);
  }
  const data = (await response.json().catch(() => null)) as Partial<Pairing> & { error?: string };
  if (!response.ok || !data?.code || !data.secret || !data.url) {
    throw new SlashtypeError(
      response.status === 429
        ? "Many people are connecting right now. Try again in a few minutes."
        : "Slashtype could not start connecting. Try again.",
      data?.error,
      response.status,
    );
  }
  return { code: data.code, secret: data.secret, url: data.url, startedAt: Date.now() };
}

/** Persists the key produced by browser pairing in Raycast's extension storage. */
export async function saveKey(key: string): Promise<void> {
  await LocalStorage.setItem(STORED_KEY, key);
}

export type PairingCheck = { state: "waiting" } | { state: "ready"; key: string } | { state: "ended" };

/** Whether the person approved the code in the browser yet. Returns the key without saving it so callers can verify the pairing is still current. */
export async function checkPairing(secret: string): Promise<PairingCheck> {
  const response = await fetch(`${SITE}/api/apps/pair/poll`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({ secret }),
  });
  const data = (await response.json().catch(() => null)) as { state?: string; key?: string } | null;
  if (data?.state === "ready" && data.key) {
    return { state: "ready", key: data.key };
  }
  if (data?.state === "waiting" || response.status >= 500 || !data) return { state: "waiting" };
  return { state: "ended" };
}

/** One request to the library's API, with the key from the extension's preferences. */
export async function slashtype<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  const typed = typedKey();
  const key = typed || (await LocalStorage.getItem<string>(STORED_KEY));
  if (!key) throw new SlashtypeError("Connect Raycast to your Slashtype library first.", "not_connected", 401);
  let response: Response;
  try {
    response = await fetch(`${SITE}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${key}`,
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
  // A key connecting made that no longer opens the library (turned off on the website) is forgotten, so the next
  // command offers to connect again. A key typed in the preferences stays there for the person to change.
  if (response.status === 401 && !typed) await LocalStorage.removeItem(STORED_KEY);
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
