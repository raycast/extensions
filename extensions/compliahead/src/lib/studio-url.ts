import { getPreferenceValues, open, showHUD } from "@raycast/api";
import { isValidInputString } from "./cli-runner";

export const STUDIO_DEFAULT_PORT = "8432";
export const STUDIO_DEFAULT_HOST = "localhost";
export const STUDIO_LOOPBACK_PREFIXES: Readonly<Record<string, string>> = {
  "127.0.0.1": "http://127.0.0.1:",
  localhost: "http://localhost:",
};
export const ALLOWED_STUDIO_TABS = new Set([
  "covenant",
  "readiness",
  "shields",
  "quorum",
  "inchat",
]);

interface StudioPreferences {
  studioPort?: string;
  workspaceRoot?: string;
}

export function parseStudioPort(value: unknown): number | null {
  const text =
    typeof value === "number"
      ? String(value)
      : typeof value === "string"
        ? value.trim()
        : value;
  if (text === undefined || text === null || text === "") {
    return Number(STUDIO_DEFAULT_PORT);
  }
  if (typeof text !== "string" || !/^[0-9]{1,5}$/.test(text)) {
    return null;
  }
  const port = Number(text);
  return port >= 1 && port <= 65535 ? port : null;
}

export function buildStudioOrigin(
  host?: string | null,
  port?: string | number | null,
): { ok: true; origin: string } | { ok: false; error: string } {
  const h =
    host === undefined || host === null || host === ""
      ? STUDIO_DEFAULT_HOST
      : host;
  if (
    typeof h !== "string" ||
    !Object.prototype.hasOwnProperty.call(STUDIO_LOOPBACK_PREFIXES, h)
  ) {
    return { ok: false, error: "STUDIO_HOST_NOT_LOOPBACK" };
  }
  const p = parseStudioPort(port);
  if (p === null) {
    return { ok: false, error: "INVALID_STUDIO_PORT" };
  }
  return { ok: true, origin: `${STUDIO_LOOPBACK_PREFIXES[h]}${p}/` };
}

export function readStudioPreferences(): StudioPreferences {
  try {
    const prefs = getPreferenceValues<StudioPreferences>();
    return prefs && typeof prefs === "object" ? prefs : {};
  } catch {
    return {};
  }
}

export async function openStudioTarget(
  pathAndQuery: string,
  fallbackErrorLabel: string,
) {
  if (
    !isValidInputString(pathAndQuery, 512) ||
    pathAndQuery.includes("..") ||
    pathAndQuery.includes("\\")
  ) {
    await showHUD(`${fallbackErrorLabel}: INVALID_STUDIO_PATH`);
    return;
  }
  const prefs = readStudioPreferences();
  const origin = buildStudioOrigin(STUDIO_DEFAULT_HOST, prefs.studioPort);
  if (!origin.ok) {
    await showHUD(`${fallbackErrorLabel}: ${origin.error}`);
    return;
  }
  const cleanSuffix = pathAndQuery.startsWith("/")
    ? pathAndQuery.slice(1)
    : pathAndQuery;
  await open(`${origin.origin}${cleanSuffix}`);
}
