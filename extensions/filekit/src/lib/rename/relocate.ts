import { randomUUID } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { errnoCode } from "../errors";
import { renameNoReplace, type TransferDeps } from "../filesystem/transfer";

export interface Relocation {
  from: string;
  to: string;
}

export interface RelocationResult {
  done: Relocation[];
  failed: { relocation: Relocation; reason: string }[];
}

function reasonFor(error: unknown, r: Relocation): string {
  if (errnoCode(error) === "EEXIST") {
    return `“${basename(r.to)}” already exists`;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Moves many items at once in two passes: every source first goes to a hidden temporary name next
 * to itself, then each temp goes to its target. This makes swaps (a↔b), chains (a→b, b→c) and
 * case-only renames safe. Nothing is ever replaced; an item that can't reach its target goes back.
 */
export async function relocateAll(relocations: Relocation[], deps?: TransferDeps): Promise<RelocationResult> {
  const staged: { relocation: Relocation; temp: string }[] = [];
  const failed: RelocationResult["failed"] = [];

  for (const relocation of relocations) {
    const temp = join(dirname(relocation.from), `.filekit-rename-${randomUUID()}`);
    try {
      await renameNoReplace(relocation.from, temp, deps);
      staged.push({ relocation, temp });
    } catch (error) {
      failed.push({ relocation, reason: reasonFor(error, relocation) });
    }
  }

  const done: Relocation[] = [];
  for (const { relocation, temp } of staged) {
    try {
      await renameNoReplace(temp, relocation.to, deps);
      done.push(relocation);
    } catch (error) {
      let reason = reasonFor(error, relocation);
      try {
        await renameNoReplace(temp, relocation.from, deps);
      } catch {
        reason += `. It was left at ${temp}`;
      }
      failed.push({ relocation, reason });
    }
  }
  return { done, failed };
}
