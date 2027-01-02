import { type Application, getApplications } from "@raycast/api";
import type { Preferences } from "../prefs";
import {
  KNOWN_CODE_EDITORS,
  KNOWN_GIT_CLIENTS,
  KNOWN_TERMINALS,
  pickInstalled,
  TERMINAL_APP,
  type AppLike,
} from "./catalog";

export type AppSource = "preference" | "detected" | "default";

export interface ResolvedApp {
  app?: AppLike;
  source: AppSource;
}

let installed: Promise<Application[]> | undefined;

function apps(): Promise<Application[]> {
  installed ??= getApplications().catch(() => []);
  return installed;
}

export async function resolveTerminal(prefs: Preferences): Promise<ResolvedApp & { app: AppLike }> {
  if (prefs.preferredTerminal) return { app: prefs.preferredTerminal, source: "preference" };
  const found = pickInstalled(await apps(), KNOWN_TERMINALS);
  return found ? { app: found, source: "detected" } : { app: TERMINAL_APP, source: "default" };
}

/** Code editor: the preference, else an installed code editor, else none (the system's text editor). */
export async function resolveCodeEditor(prefs: Preferences): Promise<ResolvedApp> {
  if (prefs.defaultEditor) return { app: prefs.defaultEditor, source: "preference" };
  const found = pickInstalled(await apps(), KNOWN_CODE_EDITORS);
  return found ? { app: found, source: "detected" } : { source: "default" };
}

export async function resolveTextEditor(prefs: Preferences): Promise<ResolvedApp> {
  if (prefs.textEditor) return { app: prefs.textEditor, source: "preference" };
  return prefs.defaultEditor ? { app: prefs.defaultEditor, source: "preference" } : { source: "default" };
}

export async function resolveImageEditor(prefs: Preferences): Promise<ResolvedApp> {
  return prefs.imageEditor ? { app: prefs.imageEditor, source: "preference" } : { source: "default" };
}

export async function resolveGitClient(prefs: Preferences): Promise<ResolvedApp> {
  if (prefs.gitClient) return { app: prefs.gitClient, source: "preference" };
  const found = pickInstalled(await apps(), KNOWN_GIT_CLIENTS);
  return found ? { app: found, source: "detected" } : { source: "default" };
}

export function describeResolved(r: ResolvedApp, fallback: string): string {
  if (!r.app) return fallback;
  return r.source === "preference" ? r.app.name : r.source === "detected" ? `${r.app.name} (detected)` : r.app.name;
}
