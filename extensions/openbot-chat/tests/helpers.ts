import path from "path";
import type { FetchInit, FetchLike, OpenBotClient } from "../src/lib/client";
import type { AutomationFs } from "../src/lib/automation";
import type { HistoryStore } from "../src/lib/history";
import type { Agent, MessageReceipt, OpenBotIssue } from "../src/lib/types";

export function memoryStore(): HistoryStore & { snapshot: () => string | undefined; key: () => string | undefined } {
  let stored: { key: string; value: string } | undefined;
  return {
    getItem: async (key) => (stored?.key === key ? stored.value : undefined),
    setItem: async (key, value) => {
      stored = { key, value };
    },
    snapshot: () => stored?.value,
    key: () => stored?.key,
  };
}

export function automationFs(input: {
  dirExists: boolean;
  files?: Record<string, string>;
}): AutomationFs & { reads: string[] } {
  const reads: string[] = [];
  return {
    reads,
    exists: () => input.dirExists,
    readText: (filePath) => {
      const name = path.basename(filePath);
      reads.push(name);
      const value = input.files?.[name];
      if (value === undefined) throw new Error(`missing ${name}`);
      return value;
    },
  };
}

export function mockFetch(
  handler: (url: string, init: FetchInit, call: number) => { status: number; body?: unknown } | { error: true }
): { fetchImpl: FetchLike; calls: { url: string; init: FetchInit }[] } {
  const calls: { url: string; init: FetchInit }[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const result = handler(url, init, calls.length);
    if ("error" in result) throw new Error("connect ECONNREFUSED 127.0.0.1");
    return {
      status: result.status,
      text: async () => (result.body === undefined ? "" : JSON.stringify(result.body)),
    };
  };
  return { fetchImpl, calls };
}

export function fakeClient(options: {
  agents?: Agent[];
  listIssue?: OpenBotIssue;
  sendIssue?: OpenBotIssue;
  receipt?: MessageReceipt;
}): OpenBotClient & { posts: { agentId: string; text: string; clientMessageId: string }[] } {
  const posts: { agentId: string; text: string; clientMessageId: string }[] = [];
  return {
    posts,
    listAgents: async () =>
      options.listIssue ? { ok: false, issue: options.listIssue } : { ok: true, value: options.agents ?? [] },
    pending: async () => {
      throw new Error("pending is not used");
    },
    delivery: async () => {
      throw new Error("delivery is not used");
    },
    sendMessage: async (agentId, text, clientMessageId) => {
      posts.push({ agentId, text, clientMessageId });
      if (options.sendIssue) return { ok: false, issue: options.sendIssue };
      return {
        ok: true,
        value: options.receipt ?? {
          messageId: "message-1",
          deliveries: [{ id: "delivery-1", recipientAgentId: agentId, status: "queued", position: 1 }],
        },
      };
    },
  };
}

export const TOKEN = "local-test-token-value";

export function credentials(token = TOKEN) {
  return () => ({ ok: true as const, baseUrl: "http://127.0.0.1:4317", token });
}
