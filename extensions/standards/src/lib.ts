import { closeMainWindow, getPreferenceValues, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { createHash } from "node:crypto";

const prefs = () => getPreferenceValues<Preferences>();
const trim = (u: string) => u.replace(/\/+$/, "");

export const appUrl = (path: string) => `${trim(prefs().appUrl)}${path}`;

export async function openApp(path: string) {
  await open(appUrl(path));
}

/** Opens a Standards page from a command without a view. */
export async function openAndClose(path: string) {
  try {
    await openApp(path);
    await closeMainWindow();
  } catch (e) {
    await failToast("Could not open Standards", e);
  }
}

/** Identifies the configured workspace without storing its API key. */
export function workspaceId() {
  const { apiKey, apiUrl, appUrl } = prefs();
  return createHash("sha256").update([apiUrl, appUrl, apiKey].join("\n")).digest("hex").slice(0, 16);
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { apiKey, apiUrl } = prefs();
  const res = await fetch(`${trim(apiUrl)}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as T;
}

export async function failToast(title: string, error: unknown) {
  await showFailureToast(error, { title });
}

export async function askAi(question: string) {
  const session = await api<{ id: string }>("/agents/sessions", {
    method: "POST",
    body: { mode: "interactive", name: question.slice(0, 120) },
  });
  await api(`/agents/sessions/${session.id}/messages`, { method: "POST", body: { content: question } });
  await openApp(`/chat/${session.id}`);
}
