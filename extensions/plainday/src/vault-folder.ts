// The extension's Vault setting, the vault's folder, checked the same way for all three commands.
// No Raycast APIs in this file: the tests run it in plain Node.
import fs from "node:fs";
import path from "node:path";

// What's wrong with the setting, or null when it's a vault's folder
export function vaultFolderProblem(root: string | undefined): string | null {
  if (!root) return "Choose your vault folder";
  if (!fs.existsSync(path.join(root, ".obsidian"))) return `Not an Obsidian vault: ${root}`;
  return null;
}

// The Vault setting is empty or isn't a vault: the caller says so and opens the settings. Navigate Calendar
// and Next Event hide their Obsidian actions while it's empty, so there it's a folder that isn't a vault.
export class VaultFolderError extends Error {}

// The vault's name, which Obsidian takes from its folder
export function vaultNameOf(root: string | undefined): string {
  const problem = vaultFolderProblem(root);
  if (problem !== null || !root) throw new VaultFolderError(problem ?? "Choose your vault folder");
  return path.basename(root);
}
