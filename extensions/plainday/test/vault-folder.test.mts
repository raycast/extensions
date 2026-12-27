// Tests for src/vault-folder.ts: the one Vault setting, as all three commands read it
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { VaultFolderError, vaultFolderProblem, vaultNameOf } from "../src/vault-folder.ts";

test("a vault's name is its folder's name", () => {
  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "plainday-raycast-")), "Demo Vault");
  fs.mkdirSync(path.join(root, ".obsidian"), { recursive: true });
  assert.equal(vaultFolderProblem(root), null);
  assert.equal(vaultNameOf(root), "Demo Vault");
  assert.equal(vaultNameOf(`${root}/`), "Demo Vault");
});

test("no folder, or one that isn't a vault, is an error that says which", () => {
  assert.throws(() => vaultNameOf(undefined), { message: "Choose your vault folder" });
  assert.throws(() => vaultNameOf(""), VaultFolderError);
  assert.throws(() => vaultNameOf(os.tmpdir()), { message: `Not an Obsidian vault: ${os.tmpdir()}` });
});
