import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import type { ConflictHandlers } from "../src/lib/filesystem/create";

const dirs: string[] = [];

export async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "file-kit-test-"));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (dirs.length > 0) {
    const dir = dirs.pop() as string;
    await rm(dir, { recursive: true, force: true });
  }
});

/** A "trash" that records paths and removes them, standing in for Finder's Trash. */
export function fakeTrash() {
  const trashed: string[] = [];
  return {
    trashed,
    trash: async (path: string) => {
      trashed.push(path);
      await rm(path, { recursive: true, force: true });
    },
  };
}

export function handlers(overrides: Partial<ConflictHandlers> = {}) {
  const t = fakeTrash();
  return { trashed: t.trashed, handlers: { policy: "keep-both", trash: t.trash, ...overrides } as ConflictHandlers };
}
