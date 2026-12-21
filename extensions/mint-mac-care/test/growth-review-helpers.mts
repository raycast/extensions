// Shared by the tests of the review of 2026-12-03 for Show Disk Growth (output/raycast-release-2026-12/review-claude.md
// C-F6, C-F7, C-F15, C-F23; review-codex.md X-F3): a history made here, read by the real read, run through the real
// model. None is copied from a Mac.

import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFolderHistory } from "../src/growth-history.ts";
import type { FolderHistory } from "../src/growth-history.ts";
import { growthModel } from "../src/growth-parts.ts";
import type { GrowthModel, ScanRow } from "../src/growth-parts.ts";

export const HOME = "/Users/fixture";
export const L = `${HOME}/Library`;
export const MB = 1_000_000;
export const KIB = 1024;
export const kib = (mb: number) => Math.round((mb * MB) / KIB);
/** Noon (or `hour`) of Nov 1 + `day`, 2026, in seconds, as Mint writes `at`. */
export const at = (day: number, hour = 12) => Math.floor(new Date(2026, 10, 1 + day, hour).getTime() / 1000);
const dir = mkdtempSync(join(tmpdir(), "mint-growth-review-"));
let files = 0;
export function write(lines: object[]): string {
  const file = join(dir, `history-${(files += 1)}.jsonl`);
  writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n") + "\n");
  return file;
}
export async function historyOf(lines: object[]): Promise<FolderHistory> {
  const read = await readFolderHistory(write(lines));
  assert.equal(read.status, "ok");
  return (read as { history: FolderHistory }).history;
}
/** A line's `u`: each folder's size in MB, as Mint's `[KiB, files, last use, last write]`. */
export const row = (sizes: Record<string, number>) =>
  Object.fromEntries(Object.entries(sizes).map(([path, mb]) => [path, [kib(mb), 1, 0, 0]]));
export function model(history: FolderHistory, rows: ScanRow[] = []): GrowthModel {
  return growthModel({ history, rows, atlas: [], home: HOME, rowsFrom: "mint" }).model;
}
/** Each bucket's parts as [title, change in MB, gone]. */
export const grew = (m: GrowthModel) =>
  Object.fromEntries(
    m.buckets.map((bucket) => [
      bucket.key,
      bucket.parts.map((part) => [part.title, Math.round((part.change ?? 0) / MB), part.gone === true]),
    ]),
  );
