import { Action, ActionPanel, getApplications, open, showToast, Toast } from "@raycast/api";
import { executeSQL } from "@raycast/utils";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Where to get Yap, tagged so yapapp.cc can count the visits this extension sends. */
export const GET_YAP_URL = "https://yapapp.cc/mac?utm_source=raycast&utm_medium=extension&utm_campaign=raycast-store";

/**
 * Yap keeps every dictation in one SQLite file on the Mac, written by the app itself:
 * the direct download and the Setapp edition in Application Support, the Mac App Store
 * edition inside its sandbox container. The extension only reads it.
 */
const HISTORY_FILES = [
  join(homedir(), "Library/Application Support/Yap/dictation-history/history.sqlite"),
  join(
    homedir(),
    "Library/Containers/cc.yapapp.mac/Data/Library/Application Support/Yap/dictation-history/history.sqlite",
  ),
];

/** The bundle ids of Yap's editions: direct download, Mac App Store, Setapp. */
const BUNDLE_IDS = ["co.founden.verba.desktop", "cc.yapapp.mac", "cc.yapapp.mac-setapp"];

export type Dictation = {
  id: string;
  text: string;
  /** Milliseconds since 1970, when Yap saved it. */
  created_at: number;
  /** What Yap did with it: inserted or sent (typed), copied (Mac App Store edition), kept, saved, or why it was not typed. */
  status: string;
  word_count: number;
};

export function historyFiles(): string[] {
  return HISTORY_FILES.filter((file) => existsSync(file));
}

const columns = "id, text, created_at, status, word_count";

/** Dictations with text, newest first, from every Yap edition on this Mac. */
export async function readDictations(limit: number): Promise<Dictation[]> {
  const files = historyFiles();
  const lists = await Promise.all(
    files.map((file) =>
      executeSQL<Dictation>(
        file,
        `SELECT ${columns} FROM dictations WHERE length(trim(text)) > 0 ORDER BY created_at DESC LIMIT ${Math.max(1, Math.floor(limit))}`,
      ),
    ),
  );
  return lists
    .flat()
    .sort((a, b) => b.created_at - a.created_at)
    .slice(0, limit);
}

/** The newest dictation with text, or null when Yap has none on this Mac. */
export async function lastDictation(): Promise<Dictation | null> {
  const [newest] = await readDictations(1);
  return newest ?? null;
}

/** A short note for a dictation Yap did not type into an app itself, or null when it did. */
export function statusLabel(status: string): string | null {
  if (status === "inserted" || status === "sent" || status === "copied") return null;
  if (status === "kept") return "Kept";
  if (status === "saved") return "Saved";
  if (status === "focus-changed") return "Not typed: focus changed";
  return "Not typed";
}

/** The installed Yap app, whichever edition, or null. */
export async function findYap() {
  const apps = await getApplications();
  return apps.find((app) => app.bundleId && BUNDLE_IDS.includes(app.bundleId)) ?? null;
}

/** The toast and action shown when Yap is not on this Mac. */
export async function showYapMissing(message = "Yap has no dictations on this Mac yet") {
  await showToast({
    style: Toast.Style.Failure,
    title: message,
    message: "Get Yap, the offline dictation app for Mac",
    primaryAction: { title: "Get Yap for Mac", onAction: () => open(GET_YAP_URL) },
  });
}

export function GetYapAction() {
  return <Action.OpenInBrowser title="Get Yap for Mac" url={GET_YAP_URL} />;
}

export function GetYapPanel() {
  return (
    <ActionPanel>
      <GetYapAction />
    </ActionPanel>
  );
}
