import { closeMainWindow, getApplications, open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const bundleID = "com.jolleyapp.maczones";
const dataFolder = join(homedir(), "Library", "Application Support", "MacZones");

export type Item = { id: string; name: string };

/** Layouts and scenes come straight from MacZones' own files. */
export async function readItems(file: "library.json" | "sessions.json", key: "layouts" | "sessions"): Promise<Item[]> {
  let text: string;
  try {
    text = await readFile(join(dataFolder, file), "utf8");
  } catch (error) {
    // MacZones writes the file the first time there's something to save.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const items = JSON.parse(text)[key] as Item[] | undefined;
  return (items ?? []).map(({ id, name }) => ({ id, name }));
}

async function linksAreOn(): Promise<boolean> {
  try {
    const { stdout } = await run("/usr/bin/defaults", ["read", bundleID, "urlActionsEnabled"]);
    return stdout.trim() === "1";
  } catch {
    return false; // never set, which means off
  }
}

type Kind = "scene" | "layout" | "zone" | "action";
type Values = Record<string, string | undefined>;

export async function runAction(kind: Kind, values: Values) {
  try {
    await openLink(kind, values);
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't run the MacZones action" });
  }
}

async function openLink(kind: Kind, values: Values) {
  const app = (await getApplications()).find(({ bundleId }) => bundleId === bundleID);
  if (!app) {
    await showToast({
      style: Toast.Style.Failure,
      title: "MacZones isn't installed",
      primaryAction: { title: "Get MacZones", onAction: () => open("https://maczones.app") },
    });
    return;
  }
  if (!(await linksAreOn())) {
    await showToast({
      style: Toast.Style.Failure,
      title: "MacZones isn't accepting links",
      message: "Turn on Let links run MacZones actions in Settings → General.",
      primaryAction: { title: "Open MacZones", onAction: () => open(app.path) },
    });
    return;
  }
  const query = Object.entries(values)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  await closeMainWindow();
  try {
    // -g keeps the window you're working in at the front.
    await run("/usr/bin/open", ["-g", "-b", bundleID, `maczones://run/${kind}?${query}`]);
  } catch {
    await showToast({ style: Toast.Style.Failure, title: "Couldn't open MacZones" });
  }
}
