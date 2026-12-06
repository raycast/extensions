import { readFileSync } from "node:fs"
import { join } from "node:path"
import { DEFAULT_BASE_URL } from "@nohead/sdk"
import { environment } from "@raycast/api"

/**
 * The API the extension signs in to and calls, and the `resource` its
 * tokens are for: Nohead's, or in development the one
 * `NOHEAD_API_URL=… npm run dev` names, whose sign-in is kept apart.
 */
export const API: string =
  (environment.isDevelopment && developmentApi()) || DEFAULT_BASE_URL

/** The API `npm run dev` left among the build's assets, if any. */
function developmentApi(): string | undefined {
  try {
    const file = join(environment.assetsPath, "development-api")
    return readFileSync(file, "utf8").trim() || undefined
  } catch {
    return undefined
  }
}

/**
 * Who's asking, as the Nohead-Client header names it on every request to
 * the API, sign-in's too: Nohead's activity shows the changes as Raycast's.
 */
export const CLIENT = "raycast"
