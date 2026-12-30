import { readFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { isCompanionVersion } from "./companion-release";

export const maxBytes = 1024 * 1024;
// Install the manifest last so an interrupted update still advertises the previous version.
export const searchCompanionFiles = ["background.js", "manifest.json"] as const;
export type SearchCompanion = { version: string; files: Record<(typeof searchCompanionFiles)[number], string> };

export function companion(manifest: string, background: string): SearchCompanion {
  const parsed = JSON.parse(manifest);
  // Changes to browser permissions or entry points require a new App Hopper build.
  const expected = {
    manifest_version: 3,
    name: "App Hopper for Search",
    version: parsed?.version,
    description: parsed?.description,
    permissions: ["tabs", "nativeMessaging"],
    incognito: "not_allowed",
    background: { service_worker: "background.js" },
  };
  if (
    !isCompanionVersion(parsed?.version) ||
    typeof parsed.description !== "string" ||
    !isDeepStrictEqual(parsed, expected)
  ) {
    throw new Error("Unexpected Search companion manifest or permissions");
  }
  if (!background.trim() || Buffer.byteLength(background) + Buffer.byteLength(manifest) > maxBytes) {
    throw new Error("Search companion files are empty or too large");
  }
  return { version: parsed.version, files: { "manifest.json": manifest, "background.js": background } };
}

export async function bundledSearchCompanion(assets: string) {
  const read = (name: string) => readFile(path.join(assets, "search-companion", name), "utf8");
  return companion(await read("manifest.json"), await read("background.js"));
}
