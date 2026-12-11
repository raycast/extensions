// A store, a synced folder and a stand-in for the Trash under one temporary directory.
// Also used by the helper scripts that run as their own process, so it must not import node:test.
import fs from "node:fs";
import path from "node:path";
import type { FolderEnv } from "../../src/storage/folder";
import { storePaths } from "../../src/storage/store";

export interface TestFolder {
  env: FolderEnv;
  support: string;
  folder: string;
  trashDir: string;
  /** Names of the files moved to the Trash, in order. */
  trashed: string[];
  /** Makes every move to the Trash fail, as on a network drive without one. */
  breakTrash: (broken: boolean) => void;
}

export const makeFolderEnv = (root: string, overrides: Partial<FolderEnv> = {}): TestFolder => {
  const support = path.join(root, "support");
  const folder = path.join(root, "folder");
  const trashDir = path.join(root, "trash");
  for (const dir of [support, folder, trashDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const trashed: string[] = [];
  let broken = false;
  const env: FolderEnv = {
    paths: storePaths(support),
    folder,
    trash: async (filePaths) => {
      await new Promise((resolve) => setImmediate(resolve));
      if (broken) {
        throw new Error("The Trash is not available");
      }
      for (const filePath of filePaths) {
        const name = path.basename(filePath);
        const unique = `${process.pid}-${String(trashed.length).padStart(3, "0")} ${name}`;
        fs.renameSync(filePath, path.join(trashDir, unique));
        trashed.push(name);
      }
    },
    tagColor: () => "blue",
    platform: "darwin",
    ...overrides,
  };
  return {
    env,
    support,
    folder,
    trashDir,
    trashed,
    breakTrash: (value) => {
      broken = value;
    },
  };
};
