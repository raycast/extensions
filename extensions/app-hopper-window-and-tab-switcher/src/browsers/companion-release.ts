export interface FirefoxCompanionRelease {
  version: string;
  xpiUrl: string;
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

export function isFirefoxAssetUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^https:\/\/api\.github\.com\/repos\/chenghsj\/app-hopper\/releases\/assets\/[1-9]\d*$/.test(value)
  );
}
