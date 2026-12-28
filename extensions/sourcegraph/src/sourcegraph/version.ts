import { getProxiedFetch } from "./gql/fetchProxy";

async function getInstanceVersion(instance: string, prefs: Preferences): Promise<string> {
  // Normalize to avoid `//__version` if callers ever pass a trailing slash
  const baseUrl = instance.replace(/\/$/, "");
  const fetchFn = getProxiedFetch(prefs.customInstanceProxy);

  const response = await fetchFn(`${baseUrl}/__version`);
  if (!response.ok) {
    throw new Error(`Request to ${baseUrl}/__version failed with status ${response.status} ${response.statusText}`);
  }

  return (await response.text()).trim();
}

/**
 * compareVersion compares a Sourcegraph version with the given release, returning a negative
 * number if it's older, 0 if it's the same release, and a positive number if it's newer. Versions
 * that aren't semver, such as Sourcegraph Cloud's, and development builds return null.
 */
function compareVersion(versionText: string, release: { major: number; minor: number; patch: number }): number | null {
  // Development builds report this version, but are built from the latest code.
  if (versionText === "0.0.0+dev") {
    return null;
  }
  const match = versionText.match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!match) {
    return null;
  }
  const [major, minor, patch] = match.slice(1).map((part) => parseInt(part, 10));
  // Extra safety in case something weird sneaks through (e.g. huge strings, overflow)
  if ([major, minor, patch].some(Number.isNaN)) {
    return null;
  }
  return major - release.major || minor - release.minor || patch - release.patch;
}

export async function checkHasBuiltinOAuth(instance: string, prefs: Preferences): Promise<boolean> {
  const comparison = compareVersion(await getInstanceVersion(instance, prefs), { major: 6, minor: 10, patch: 0 });
  // Only allow > 6.10.0, and assume versions that aren't semver have the client.
  return comparison === null || comparison > 0;
}

/**
 * checkHasNotifications returns the instance's version and whether it has every notification
 * field the extension queries, which arrived in 8.3.0. Versions that aren't semver, such as
 * Sourcegraph Cloud, are assumed to be newer.
 */
export async function checkHasNotifications(
  instance: string,
  prefs: Preferences,
): Promise<{ supported: boolean; version: string }> {
  const version = await getInstanceVersion(instance, prefs);
  const comparison = compareVersion(version, { major: 8, minor: 3, patch: 0 });
  return { supported: comparison === null || comparison >= 0, version };
}
