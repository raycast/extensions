import { execFileSync } from "node:child_process";
import { PLIST_PATH } from "./constants";

/** Spokenly stores many preferences as Data containing JSON. */
export function readJSONPref<T>(
  key: string,
  plistPath: string = PLIST_PATH,
): T {
  // plutil treats dots as path separators unless they are escaped.
  const keyPath = key.replaceAll("\\", "\\\\").replaceAll(".", "\\.");
  const base64 = execFileSync(
    "/usr/bin/plutil",
    ["-extract", keyPath, "raw", "-expect", "data", "-o", "-", plistPath],
    {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  ).trim();
  return JSON.parse(Buffer.from(base64, "base64").toString("utf-8")) as T;
}

export function tryReadJSONPref<T>(
  key: string,
  plistPath: string = PLIST_PATH,
): T | null {
  try {
    return readJSONPref<T>(key, plistPath);
  } catch {
    return null;
  }
}
