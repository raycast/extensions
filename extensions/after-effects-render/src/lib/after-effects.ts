// Finds the installed After Effects versions with `after-effects-versions`, and the aerender
// that comes with each one. No Raycast imports, so it can be tested on its own.

import { accessSync, constants, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { findAfterEffectsVersions, type AfterEffectsInstall } from "after-effects-versions";

export type AfterEffects = {
  /** "Adobe After Effects 2027" or "Adobe After Effects (Beta)" */
  name: string;
  /** "27.0.1" when the install says, else null. */
  version: string | null;
  /** The major version, like 27, used to check a project can be opened. Null when unknown. */
  major: number | null;
  beta: boolean;
  aerenderPath: string;
};

function isExecutable(path: string) {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Where aerender sits for an install. On a Mac it's next to the .app, in the install folder
 * ("/Applications/Adobe After Effects 2027/aerender"). On Windows it's in Support Files, next to AfterFX.exe.
 */
export function aerenderCandidates(install: Pick<AfterEffectsInstall, "platform" | "path" | "exe">): string[] {
  if (install.platform === "win") {
    const folder = install.exe ? dirname(install.exe) : join(install.path, "Support Files");
    return [join(folder, "aerender.exe")];
  }
  const folder = dirname(install.path);
  return [join(folder, "aerender"), join(folder, "Support Files", "aerender")];
}

/**
 * The major version from what `after-effects-versions` reports: "27.0.1" gives 27. Windows only has the year
 * from the folder name, and since 2022 the major version is the year minus 2000 ("2025" gives 25).
 */
export function majorOf(version: string | null): number | null {
  if (!version) return null;
  const first = Number(version.split(".")[0]);
  if (!Number.isFinite(first) || first <= 0) return null;
  if (first >= 2022) return first - 2000;
  if (first >= 1000) return null; // Years before 2022 don't map cleanly.
  return first;
}

const compareVersions = (a: string | null, b: string | null) => {
  const pa = (a ?? "").split(".").map((p) => parseInt(p, 10) || 0);
  const pb = (b ?? "").split(".").map((p) => parseInt(p, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
};

export function toAfterEffects(installs: AfterEffectsInstall[], exists = isExecutable): AfterEffects[] {
  const seen = new Set<string>();
  const apps: AfterEffects[] = [];
  for (const install of installs) {
    const aerenderPath = aerenderCandidates(install).find(exists);
    if (!aerenderPath || seen.has(aerenderPath)) continue;
    seen.add(aerenderPath);
    apps.push({
      name: install.name,
      version: install.version,
      major: majorOf(install.version),
      beta: /beta/i.test(install.name),
      aerenderPath,
    });
  }
  // Newest first, the Beta on top since it's usually the newest of all.
  return apps.sort((a, b) => Number(b.beta) - Number(a.beta) || compareVersions(b.version, a.version));
}

/** Every After Effects install that has aerender, newest first. */
export async function findAfterEffects(): Promise<AfterEffects[]> {
  return toAfterEffects(await findAfterEffectsVersions());
}

/** "Adobe After Effects 2027 (27.0.1)" */
export const appLabel = (app: AfterEffects) => (app.version ? `${app.name} (${app.version})` : app.name);
