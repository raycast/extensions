import { PopToRootType, closeMainWindow, getPreferenceValues, open, showHUD } from "@raycast/api";
import { createStandards } from "@standards/client";
import { createHash, randomUUID } from "node:crypto";
import { failToast } from "./errors";

const prefs = () => getPreferenceValues<Preferences>();
const trim = (u: string) => u.replace(/\/+$/, "");

/** The Standards SDK, on the configured workspace. */
export function standards() {
  const { apiKey, apiUrl } = prefs();
  return createStandards({ apiKey, baseUrl: trim(apiUrl) });
}

export const appUrl = (path: string) => `${trim(prefs().appUrl)}${path}`;

export async function openApp(path: string) {
  await open(appUrl(path));
}

const reset = { clearRootSearch: true, popToRootType: PopToRootType.Immediate };

/** Closes Raycast and resets it: the next opening starts from an empty root search. */
export async function finish(message?: string) {
  if (message) await showHUD(message, reset);
  else await closeMainWindow(reset);
}

/** Opens a Standards page from a command without a view. */
export async function openAndClose(path: string) {
  try {
    await openApp(path);
    await finish();
  } catch (e) {
    await failToast("Could not open Standards", e);
  }
}

/** Identifies the configured workspace without storing its API key. */
export function workspaceId() {
  const { apiKey, apiUrl, appUrl } = prefs();
  return createHash("sha256").update([apiUrl, appUrl, apiKey].join("\n")).digest("hex").slice(0, 16);
}

/** The ids of a question not yet delivered, so a retry cannot create a second conversation. */
const undelivered = new Map<string, { sessionId: string; messageId: string }>();
const sending = new Map<string, Promise<void>>();

async function send(question: string) {
  const ids = undelivered.get(question) ?? { sessionId: randomUUID(), messageId: randomUUID() };
  undelivered.set(question, ids);
  const client = standards();
  await client.agentSessions.create({ mode: "interactive", name: question.slice(0, 120), id: ids.sessionId });
  await client.agentMessages.send({ id: ids.sessionId, content: question, clientMessageId: ids.messageId });
  undelivered.delete(question);
  await openApp(`/chat/${ids.sessionId}`);
}

export function askAi(question: string) {
  let run = sending.get(question);
  if (!run) {
    run = send(question).finally(() => sending.delete(question));
    sending.set(question, run);
  }
  return run;
}
