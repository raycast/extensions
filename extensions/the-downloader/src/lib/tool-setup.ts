import fs from "node:fs";
import {
  getDenoPath,
  getGalleryDlPath,
  getMonolithPath,
  getffmpegPath,
  getffprobePath,
  getytdlPath,
} from "../utils.js";
import { homebrewFormulaFor, wingetIdFor } from "./tools.js";

export { runtimeFor } from "./js-runtime.js";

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
