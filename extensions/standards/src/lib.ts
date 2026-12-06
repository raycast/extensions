import { getPreferenceValues, open, showToast, Toast } from "@raycast/api";

interface Prefs {
  apiKey: string;
  apiUrl: string;
  appUrl: string;
}

const prefs = () => getPreferenceValues<Prefs>();
const trim = (u: string) => u.replace(/\/+$/, "");

export const appUrl = (path: string) => `${trim(prefs().appUrl)}${path}`;

export async function openApp(path: string) {
  await open(appUrl(path));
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
  await showToast({
    style: Toast.Style.Failure,
    title,
    message: error instanceof Error ? error.message : String(error),
  });
}

export async function askAi(question: string) {
  const session = await api<{ id: string }>("/agents/sessions", {
    method: "POST",
    body: { mode: "interactive", name: question.slice(0, 120) },
  });
  await api(`/agents/sessions/${session.id}/messages`, { method: "POST", body: { content: question } });
  await openApp(`/chat/${session.id}`);
}
