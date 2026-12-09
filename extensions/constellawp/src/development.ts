import { environment } from "@raycast/api";

/**
 * To point the extension at a development instance of ConstellaWP, set its
 * address here, such as "http://localhost:8000", then run `npm run dev`.
 *
 * Only `npm run dev` reads it: a build installed from the Store ignores it,
 * and each account then calls the region written in its token. Keep it empty
 * in what is committed.
 */
const DEVELOPMENT_API_URL = "";

/** The development address of the API, or undefined outside development. */
export function apiUrlOverride(): string | undefined {
  if (!environment.isDevelopment) return undefined;
  const value = DEVELOPMENT_API_URL.trim();
  return value === "" ? undefined : value;
}
