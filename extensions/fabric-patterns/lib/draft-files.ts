// Drafts too big for LocalStorage, which Raycast means for small values (ISC-157.5): one file per draft in the
// extension's support folder. A chain's draft holds every step's own input, so it can run to megabytes.
import { createHash, randomUUID } from "node:crypto";
import { closeSync, lstatSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { guardDir } from "./paths";

export const DRAFT_MAX_AGE_MS = 7 * 86_400_000;

/** The draft's file: its key can hold any character, so the name is a digest of it. */
export const draftFile = (dir: string, key: string) =>
  join(dir, `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`);

/** What is stored for `key`; undefined when nothing is, or it can't be read. */
export function readDraftFile(dir: string, key: string): unknown {
  try {
    const path = draftFile(dir, key);
    return lstatSync(path).isFile() ? JSON.parse(readFileSync(path, "utf8")) : undefined;
  } catch {
    return undefined;
  }
}

/** Stores the draft whole or not at all, readable by this user only, and drops drafts past their week. */
export function writeDraftFile(dir: string, key: string, text: string, patternsRoot: string) {
  const real = guardDir(dir, patternsRoot);
  dropOld(real);
  const tmp = join(real, `${randomUUID()}.tmp`);
  try {
    const fd = openSync(tmp, "wx", 0o600);
    try {
      writeFileSync(fd, text);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, draftFile(real, key));
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

export const removeDraftFile = (dir: string, key: string) => rmSync(draftFile(dir, key), { force: true });

/** The names given above, a draft's and its temp file's; nothing else in the folder is ever deleted. */
const OURS = /^(?:[0-9a-f]{32}\.json|[0-9a-f-]{36}\.tmp)$/;

/** A draft whose chain is never opened again would otherwise stay for good. One that can't go doesn't stop the write. */
function dropOld(dir: string) {
  for (const name of readdirSync(dir).filter((n) => OURS.test(n))) {
    const path = join(dir, name);
    try {
      const st = lstatSync(path);
      if (st.isFile() && Date.now() - st.mtimeMs > DRAFT_MAX_AGE_MS) rmSync(path);
    } catch {
      /* gone already, or tried again at the next write */
    }
  }
}
