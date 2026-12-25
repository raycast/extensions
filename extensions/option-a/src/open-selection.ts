import { Clipboard, getSelectedFinderItems, getSelectedText, showHUD } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { decide, Item } from "./target";

/** With Finder in front this is the files themselves; Raycast rejects that question in any other app. */
async function selection() {
  const [files, text] = await Promise.all([
    getSelectedFinderItems().catch(() => []),
    getSelectedText().catch(() => ""),
  ]);
  const paths = files.slice(0, 10).map((file) => file.path);
  return paths.join("\n") || text;
}

async function open({ how, target }: Item) {
  const run = (...args: string[]) =>
    promisify(execFile)("/usr/bin/open", args).then(
      () => true,
      () => false,
    );
  if (how === "edit") return run("-t", target);
  if (how === "reveal") return run("-R", target);
  // A file type no app claims (.lock, .toml) still opens as text.
  return (await run(target)) || (target.startsWith("/") && (await run("-t", target)));
}

export default async function Command() {
  try {
    const { items = [], line, value } = await decide(await selection());
    if (value) await Clipboard.copy(value);
    const opened = await Promise.all(items.map(open));
    const message = opened.includes(false) ? "No app could open it" : line;
    if (message) await showHUD(message);
  } catch (error) {
    await showHUD(`Option A stopped: ${error instanceof Error ? error.message : error}`);
  }
}
