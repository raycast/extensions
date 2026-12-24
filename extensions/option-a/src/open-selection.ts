import {
  environment,
  getPreferenceValues,
  getSelectedFinderItems,
  getSelectedText,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

// The program is open source: https://github.com/Anneo22/option-a
const VERSION = "1.1.0";
const SHA256 = "d549cf9fe2578f15bcbd0f518186c738166797b39ea1002b83643cfe993c6cdb";

/** Downloads the program the first time, and keeps it only if it is exactly the expected one. */
async function program() {
  const path = join(environment.supportPath, `option-a-${VERSION}`);
  if (existsSync(path)) return path;

  await showToast({ style: Toast.Style.Animated, title: "Getting Option A ready" });
  const response = await fetch(`https://github.com/Anneo22/option-a/releases/download/v${VERSION}/option-a`);
  if (!response.ok) throw new Error(`The download failed (${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== SHA256) throw new Error("The download was not as expected");

  await mkdir(environment.supportPath, { recursive: true });
  const partial = `${path}-${process.pid}`;
  await writeFile(partial, bytes, { mode: 0o755 });
  await rename(partial, path);
  return path;
}

/** With Finder in front this is the files themselves; Raycast rejects that question in any other app. */
async function selection() {
  const [files, text] = await Promise.all([
    getSelectedFinderItems().catch(() => []),
    getSelectedText().catch(() => ""),
  ]);
  const paths = files.slice(0, 10).map((file) => file.path);
  return paths.join("\n") || text;
}

export default async function Command() {
  const text = await selection();
  if (!text.trim()) return showHUD("Nothing is highlighted");
  try {
    const settings = Object.entries(getPreferenceValues<Preferences>()).map(
      ([name, value]) => `${name} = ${value ?? ""}`,
    );
    const env = { ...process.env, OPTION_A_SETTINGS: settings.join("\n") };
    const { stdout } = await promisify(execFile)(await program(), ["--", text], { env });
    if (stdout.trim()) await showHUD(stdout.trim());
  } catch (error) {
    await showHUD(`Option A could not start: ${error instanceof Error ? error.message : error}`);
  }
}
