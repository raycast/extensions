// Keeps an open daily note's folds right around an edit made from outside Obsidian, the way the
// calendar sync does: Obsidian keeps an open note's folds by line through an outside change, so a
// folded task that gets a new entry would stay folded around its old lines and show the new one
// (seen 2026-09-21). Snapshot daily notes before the write and Refold daily notes after rebuild each
// fold from the note's text: folded tasks stay folded, and take in their new lines.
// They're Obsidian PM classes with no command under Plainday, so they're called through the CLI's
// `eval`, on `window.plainday`.
// When Obsidian isn't running, nothing is sent: RefoldOnOpen sets the folds when the note opens.
// No Raycast APIs in this file.
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CLIS = ["/usr/local/bin/obsidian", "/Applications/Obsidian.app/Contents/MacOS/obsidian-cli"];

export type Run = (cli: string, args: string[]) => Promise<void>;

const runCli: Run = (cli, args) =>
  new Promise((resolve) => {
    // A failed call only costs the folds; the edit is already made
    execFile(cli, args, { timeout: 10000 }, () => resolve());
  });

function obsidianRunning(): boolean {
  try {
    execFileSync("pgrep", ["-x", "Obsidian"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

// The CLI arguments that run one of Obsidian PM's classes in a vault. Plainday puts its classes on
// `window.plainday` (CustomJS's `window.customJS` before obsidian-pm's OBS-257, which no vault runs
// now); without it, the `?.` makes it do nothing. The vault goes before `eval`: after it, the CLI ignores it and picks
// a vault itself.
export function evalArgs(vaultRoot: string, name: string): string[] {
  return [`vault=${path.basename(vaultRoot)}`, "eval", `code=window.plainday?.${name}?.invoke()`];
}

// Runs `write` (which edits daily notes) between a snapshot and a refold, when Obsidian is running
export async function withFolds<T>(
  vaultRoot: string,
  write: () => T,
  {
    running = obsidianRunning,
    run = runCli,
    clis = CLIS,
  }: { running?: () => boolean; run?: Run; clis?: string[] } = {},
): Promise<T> {
  const cli = clis.find((c) => fs.existsSync(c));
  if (!cli || !running()) return write();
  await run(cli, evalArgs(vaultRoot, "SnapshotDailyNotes"));
  const result = write();
  await run(cli, evalArgs(vaultRoot, "RefoldDailyNotes"));
  return result;
}
