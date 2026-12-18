import fs from "node:fs";
import {
  getDenoPath,
  getGalleryDlPath,
  getMonolithPath,
  getffmpegPath,
  getffprobePath,
  getytdlPath,
} from "../utils.js";
import { needsJsRuntime } from "./detect.js";
import { homebrewFormulaFor, wingetIdFor } from "./tools.js";

const paths: Record<string, () => string> = {
  "yt-dlp": getytdlPath,
  ffmpeg: getffmpegPath,
  ffprobe: getffprobePath,
  deno: getDenoPath,
  "gallery-dl": getGalleryDlPath,
  monolith: getMonolithPath,
};

export function installed(tool: string): boolean {
  return fs.existsSync(paths[tool]());
}

export function missingTools(tools: string[]): string[] {
  return tools.filter((tool) => !installed(tool));
}

export function installPlan(tools: string[], windows: boolean): string[] {
  return [...new Set(tools.map(windows ? wingetIdFor : homebrewFormulaFor))];
}

export function runtimeFor(url: string, candidate: string): string | undefined {
  if (fs.existsSync(candidate)) return candidate;
  if (needsJsRuntime(url))
    throw new Error("YouTube requires Deno. Open The Downloader → Check Tools → Deno to install it.");
  return undefined;
}
