import { existsSync } from "node:fs";
import type { Application } from "@raycast/api";
import type { DiscoveredApplication } from "../domain/catalog";
import { normalizeAbsolutePath } from "../utils/paths";
import { isRecord } from "../utils/strings";

export type ApplicationSource = Pick<Application, "name" | "path" | "bundleId" | "localizedName">;

export interface ApplicationMappingResult {
  applications: DiscoveredApplication[];
  warnings: string[];
}

function appName(app: ApplicationSource, path: string): string {
  const candidates = [app.name, app.localizedName];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  const filename = path.split("/").filter(Boolean).at(-1) ?? "Application";
  return filename.replace(/\.app$/i, "");
}

/** Pure mapping layer, kept separate so discovery can be tested without the Raycast runtime. */
export function mapApplications(
  input: readonly ApplicationSource[],
  exists: (path: string) => boolean = existsSync,
): ApplicationMappingResult {
  const applications: DiscoveredApplication[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();

  for (const app of input) {
    const path = normalizeAbsolutePath(app.path);
    if (!path) {
      warnings.push("An application with an invalid path was ignored.");
      continue;
    }
    if (!exists(path)) {
      warnings.push(`Application "${app.name}" is not available at ${path}.`);
      continue;
    }
    const key = app.bundleId ? `bundle:${app.bundleId.toLocaleLowerCase()}` : `path:${path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    applications.push({
      name: appName(app, path),
      localizedName: typeof app.localizedName === "string" ? app.localizedName : undefined,
      path,
      bundleId: typeof app.bundleId === "string" && app.bundleId.trim() ? app.bundleId.trim() : undefined,
    });
  }

  applications.sort((a, b) => a.name.localeCompare(b.name));
  return { applications, warnings };
}

export function isApplicationLike(value: unknown): value is ApplicationSource {
  return isRecord(value) && typeof value.name === "string" && typeof value.path === "string";
}
