import { lstat, mkdir } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fingerprint } from "../filesystem/stat";
import type { OperationItem } from "../operations/types";
import { relocateAll, type Relocation } from "../rename/relocate";
import type { TransferDeps } from "../filesystem/transfer";
import type { OrganizePlanEntry } from "./types";
import { candidateName, nameKey } from "../filesystem/names";
import { readdir } from "node:fs/promises";

async function exists(path: string): Promise<boolean> {
  return lstat(path).then(
    () => true,
    () => false,
  );
}

/**
 * Creates `dir` (and missing parents up to `root`), returning the folders that were newly made,
 * shallowest first, so undo can remove them again.
 */
export async function ensureFolder(dir: string, root: string): Promise<string[]> {
  const created: string[] = [];
  const rel = relative(root, dir);
  const parts = rel && !rel.startsWith("..") ? rel.split(sep) : [];
  let current = parts.length ? root : dirname(dir);
  const chain = parts.length ? parts : [dir.slice(current.length + 1)];
  for (const part of chain) {
    current = join(current, part);
    if (!(await exists(current))) {
      await mkdir(current);
      created.push(current);
    }
  }
  return created;
}

export interface MoveRunResult {
  items: OperationItem[];
  createdFolders: string[];
  failed: { from: string; reason: string }[];
}

/** Carries out the "move"/"rename" entries of a plan. Nothing is overwritten; failures stay where they were. */
export async function executeMoves(
  root: string,
  plan: OrganizePlanEntry[],
  deps?: TransferDeps,
): Promise<MoveRunResult> {
  const todo = plan.filter((p) => p.status === "move" || p.status === "rename");
  const createdFolders: string[] = [];
  for (const dir of [...new Set(todo.map((p) => p.toDir))].sort()) {
    createdFolders.push(...(await ensureFolder(dir, root)));
  }
  const relocations: Relocation[] = todo.map((p) => ({ from: p.from, to: join(p.toDir, p.toName) }));
  const result = await relocateAll(relocations, deps);
  const items: OperationItem[] = [];
  for (const r of result.done) {
    const print = await fingerprint(r.to, { tree: true });
    if (print) items.push({ path: r.to, originalPath: r.from, fingerprint: print });
  }
  return { items, createdFolders, failed: result.failed.map((f) => ({ from: f.relocation.from, reason: f.reason })) };
}

/** Plans moving items into one folder with free names (used by "Move to Review folder"). */
export async function planIntoFolder(paths: string[], dir: string): Promise<OrganizePlanEntry[]> {
  const names = new Set(((await readdir(dir).catch(() => [])) as string[]).map(nameKey));
  const plan: OrganizePlanEntry[] = [];
  for (const path of paths) {
    const info = await lstat(path);
    const base = path.split("/").pop() as string;
    let n = 1;
    let name = base;
    while (names.has(nameKey(name))) {
      n += 1;
      name = candidateName(base, n, info.isDirectory());
    }
    names.add(nameKey(name));
    plan.push({ from: path, toDir: dir, toRel: "", toName: name, status: n > 1 ? "rename" : "move", size: info.size });
  }
  return plan;
}
