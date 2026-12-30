import fs from "node:fs";
import { needsJsRuntime } from "./detect.js";

export function runtimeFor(url: string, candidate: string): string | undefined {
  if (fs.existsSync(candidate)) return candidate;
  if (needsJsRuntime(url))
    throw new Error("YouTube requires Deno. Open The Downloader → Check Tools → Deno to install it.");
  return undefined;
}
