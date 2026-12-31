export interface FirefoxCompanionRelease {
  version: string;
  xpiUrl: string;
  sha256: string;
}

export interface SearchCompanionRelease {
  version: string;
  zipUrl: string;
  sha256: string;
}

export function isCompanionVersion(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d+\.\d+\.\d+(?:\.\d+)?$/.test(value) &&
    value.split(".").every((part) => Number.isSafeInteger(Number(part)))
  );
}

export function isNewerCompanion(candidate: string, current: string) {
  if (!isCompanionVersion(candidate)) return false;
  const target = candidate.split(".").map(Number);
  const installed = current.split(".").map(Number);
  if (!installed.every(Number.isSafeInteger)) return false;
  for (let i = 0; i < Math.max(target.length, installed.length); i++) {
    const difference = (target[i] ?? 0) - (installed[i] ?? 0);
    if (difference) return difference > 0;
  }
  return false;
}

export function hasFirefoxCompanionUpdate(versions: string[], release: FirefoxCompanionRelease): boolean {
  return versions.some((version) => isNewerCompanion(release.version, version));
}

export function searchReleaseLocation(version: string) {
  if (!isCompanionVersion(version)) throw new Error("Invalid Search companion version");
  const tag = `search-companion-v${version}`;
  const name = `app-hopper-search-companion-${version}.zip`;
  return { tag, name, zipUrl: `https://github.com/chenghsj/app-hopper/releases/download/${tag}/${name}` };
}
