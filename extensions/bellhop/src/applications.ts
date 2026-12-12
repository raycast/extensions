import { Cache, getApplications, type Application } from "@raycast/api";
import { identifierKey } from "./lib/identifiers.ts";

/**
 * Display metadata keyed by normalized bundle identifier. Paths are suitable for icons
 * and explicit Open App actions only.
 */
export type InstalledApplications = Map<string, Application>;

/**
 * Installed apps by bundle identifier. Matching is by exact identifier only,
 * so a name always stands for exactly the app the stores refer to. Empty when
 * the apps cannot be listed: names are a nicety, never a reason to fail.
 */
export async function installedApplications(): Promise<InstalledApplications> {
  const applications = await getApplications().catch(() => [] as Application[]);
  const installed: InstalledApplications = new Map();
  for (const application of applications) {
    if (application.bundleId)
      installed.set(identifierKey(application.bundleId), application);
  }
  return installed;
}

/** The app's name, its identifier when it is not installed, or a stand-in. */
export function applicationName(
  installed: InstalledApplications,
  identifier: string,
): string {
  return (
    installed.get(identifierKey(identifier))?.name ??
    (identifier || "Unknown Source")
  );
}

/** Only display names are cached. A stale cache can never affect targeting. */
export async function applicationNames(): Promise<Map<string, string>> {
  const key = "application-names";
  try {
    const cache = new Cache();
    const raw = cache.get(key);
    if (raw) {
      const { expires, entries } = JSON.parse(raw);
      if (
        Number.isFinite(expires) &&
        expires > Date.now() &&
        Array.isArray(entries) &&
        entries.every(
          (item) =>
            Array.isArray(item) &&
            typeof item[0] === "string" &&
            typeof item[1] === "string",
        )
      )
        return new Map(entries);
    }
  } catch {
    /* Rebuild expired or malformed display data. */
  }
  const apps = await installedApplications();
  const names = new Map([...apps].map(([id, app]) => [id, app.name]));
  if (names.size) {
    try {
      new Cache().set(
        key,
        JSON.stringify({
          expires: Date.now() + 3_600_000,
          entries: [...names],
        }),
      );
    } catch {
      /* A cache miss is harmless. */
    }
  }
  return names;
}
