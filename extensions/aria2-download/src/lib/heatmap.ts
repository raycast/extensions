import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { environment } from "@raycast/api";

import type { ChunkGrid } from "./bitfield";
import { renderHeatmapPng } from "./heatmap-png";
import type { Appearance } from "./heatmap-svg";

export interface HeatmapFile {
  filePath: string;
  hash: string;
}

export async function writeHeatmapFile(
  gid: string,
  grid: ChunkGrid,
  hash: string,
  appearance: Appearance,
): Promise<HeatmapFile> {
  if (!/^[0-9a-f]{16}$/i.test(gid)) {
    throw new Error("Invalid task gid");
  }
  const safeHash = hash.replace(/[^0-9a-f]/gi, "").slice(0, 16) || "empty";
  const supportPath = environment.supportPath;
  await fs.mkdir(supportPath, { recursive: true });
  const filePath = path.join(supportPath, `chunk-${gid}-${safeHash}.png`);
  await fs.writeFile(filePath, renderHeatmapPng(grid, appearance));

  try {
    const files = await fs.readdir(supportPath);
    const currentName = path.basename(filePath);
    const pngs: Array<{ name: string; mtimeMs: number }> = [];
    for (const name of files) {
      if (name.startsWith("chunk-") && name.endsWith(".svg")) {
        await fs.rm(path.join(supportPath, name), { force: true });
        continue;
      }
      if (!name.startsWith("chunk-") || !name.endsWith(".png")) continue;
      if (name === currentName) continue;
      try {
        const stat = await fs.stat(path.join(supportPath, name));
        pngs.push({ name, mtimeMs: stat.mtimeMs });
      } catch {
        // Ignore vanished files.
      }
    }
    pngs.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const old of pngs.slice(29)) {
      await fs.rm(path.join(supportPath, old.name), { force: true });
    }
  } catch {
    // Cleanup is best-effort; a stale image must never break the detail view.
  }

  return { filePath, hash: safeHash };
}

export function heatmapMarkdown(filePath: string): string {
  return `![Chunk map](${pathToFileURL(filePath).href})`;
}
