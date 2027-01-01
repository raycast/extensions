import { environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { helperPath } from "./remctl";
import type { ReminderList } from "./types";

/**
 * Real Reminders list badges (color plus emoji or official symbol), rendered by
 * RemCTL's `remctl-list-artwork` helper and kept as PNGs in the support folder.
 */
const directory = join(environment.supportPath, "badges");

function badgeKey(list: Pick<ReminderList, "color" | "badge">) {
  const source = `${list.color?.hex ?? ""}|${list.badge?.emoji ?? ""}|${list.badge?.symbol ?? ""}|v1`;
  return createHash("sha1").update(source).digest("hex").slice(0, 16);
}

export function badgePath(list: Pick<ReminderList, "color" | "badge">) {
  const path = join(directory, `${badgeKey(list)}.png`);
  return existsSync(path) ? path : undefined;
}

let symbolImages: Record<string, string> | undefined;

function symbols(): Record<string, string> {
  if (!symbolImages) {
    try {
      symbolImages = JSON.parse(readFileSync(helperPath("remctl-list-symbols.json"), "utf8"));
    } catch {
      symbolImages = {};
    }
  }
  return symbolImages ?? {};
}

export function symbolNames() {
  return Object.keys(symbols()).sort();
}

/** Render any missing badges. Cheap (~70 ms for every list) and skipped when all exist. */
export async function ensureBadges(lists: Pick<ReminderList, "color" | "badge">[]) {
  const missing = new Map<string, Pick<ReminderList, "color" | "badge">>();
  for (const list of lists) if (!badgePath(list)) missing.set(badgeKey(list), list);
  if (missing.size === 0) return false;
  const renderer = helperPath("remctl-list-artwork");
  if (!existsSync(renderer)) return false;
  const keys = [...missing.keys()];
  const input = keys.map((key, index) => {
    const list = missing.get(key)!;
    const symbol = list.badge?.symbol;
    const badge = list.badge?.emoji ? { emoji: list.badge.emoji } : symbol ? { image: symbols()[symbol] } : {};
    return { id: index, color: { hex: list.color?.hex ?? "#007AFF" }, badge };
  });
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(
      renderer,
      ["--thumbnails"],
      { timeout: 25_000, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
    child.stdin?.end(JSON.stringify(input));
  });
  const images = JSON.parse(output) as Record<string, string>;
  mkdirSync(directory, { recursive: true });
  for (const [index, dataURL] of Object.entries(images)) {
    const key = keys[Number(index)];
    if (key) writeFileSync(join(directory, `${key}.png`), Buffer.from(dataURL.split(",", 2)[1] ?? "", "base64"));
  }
  return true;
}
