import { Cache, getApplications, open } from "@raycast/api";
import type { Application } from "@raycast/api";
import { useSyncExternalStore } from "react";
import { workInAgent } from "./agents.ts";
import type { AgentHarness } from "./agents.ts";
import { openGhostty, openGraphical, openVim } from "./editors.ts";
import { settingsKey } from "./stream-cache.ts";
import { readPaths, workstream } from "./workstream.ts";
import type { Editor, Settings, StreamInfo } from "./workstream.ts";

export type Launcher = { editor: Editor } | { agent: AgentHarness };
type Visit = {
  name: string;
  launcher: Launcher;
  openedAt: number;
  count: number;
};
export type LastVisit = Visit & { path: string };
type History = Record<string, Visit>;
const history = new Cache({ namespace: "workstream-history-v1" });

function parseHistory(value: string | undefined): History {
  if (!value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

export function lastVisit(settings: Settings): LastVisit | undefined {
  const entry = Object.entries(
    parseHistory(history.get(settingsKey(settings))),
  ).sort(([, a], [, b]) => b.openedAt - a.openedAt)[0];
  if (entry) {
    const [path, visit] = entry;
    return { ...visit, path };
  }
}

export function recordVisit(
  settings: Settings,
  stream: Pick<StreamInfo, "name" | "path">,
  launcher: Launcher,
) {
  const key = settingsKey(settings);
  const visits = parseHistory(history.get(key));
  visits[stream.path] = {
    name: stream.name,
    launcher,
    openedAt: Date.now(),
    count: (visits[stream.path]?.count ?? 0) + 1,
  };
  history.set(key, JSON.stringify(visits));
}

export function useRankedStreams<T extends StreamInfo>(
  settings: Settings,
  streams: T[],
) {
  const key = settingsKey(settings);
  const raw = useSyncExternalStore(history.subscribe, () => history.get(key));
  const visits = parseHistory(raw);
  const now = Date.now();
  function score(stream: T) {
    const visit = visits[stream.path];
    if (!visit) return 0;
    const ageDays = Math.max(0, now - visit.openedAt) / 86_400_000;
    return Math.log2(visit.count + 1) / (1 + ageDays);
  }
  return [...streams].sort((a, b) => score(b) - score(a));
}

export async function openEditor(
  editor: Editor,
  path: string,
  apps: Application[],
  repos?: () => Promise<string[]>,
) {
  switch (editor) {
    case "finder":
      return open(path, "com.apple.finder");
    case "ghostty":
      return openGhostty(path, apps);
    case "vim":
      return openVim(path, apps);
    default:
      return openGraphical(editor, path, (await repos?.()) ?? [], apps);
  }
}

export async function launchStream(
  settings: Settings,
  name: string,
  launcher: Launcher,
) {
  if (
    "editor" in launcher &&
    (launcher.editor === "vscode" || launcher.editor === "zed")
  ) {
    const [paths, apps] = await Promise.all([
      readPaths(settings, name),
      getApplications(),
    ]);
    await openGraphical(launcher.editor, paths.path, paths.repos, apps);
    recordVisit(settings, { name, path: paths.path }, launcher);
    return;
  }

  const { path } = await workstream<{ path: string }>(settings, [
    "path",
    "--",
    name,
  ]);
  if ("agent" in launcher) {
    await workInAgent(launcher.agent, path, await getApplications());
  } else {
    const apps = launcher.editor === "finder" ? [] : await getApplications();
    await openEditor(launcher.editor, path, apps);
  }
  recordVisit(settings, { name, path }, launcher);
}
