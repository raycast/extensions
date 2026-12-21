import { createHash, randomBytes } from "node:crypto";
import type { AI } from "@raycast/api";
import type { ExperimentalSessionImportInput, JsonValue, OpenCodeClient, SessionInfo } from "@opencode/client";
import { extractUserPromptParts, type AttachmentDeps } from "./attachments.ts";
import type { BridgeSystemPart, BridgeToolResultItem } from "./bridge-plugin.ts";
import { createBridgeRpcClient, type BridgeRpcClient } from "./client.ts";
import { OpenCodeModelsError } from "./errors.ts";
import {
  clearStoredSessions,
  deleteStoredSession,
  loadSessionMap,
  setLastGcTimestamp,
  type StorageAdapter,
  type StoredSessionRecord,
} from "./storage.ts";
import { normalizeToolResultOutput } from "./tools.ts";

export const RAYCAST_SESSION_SOURCE = "raycast-opencode-models";
export const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const SESSION_MAX_COUNT = 50;
export const GC_INTERVAL_MS = 60 * 60 * 1000;

export type UserMessage = Extract<AI.ModelMessage, { role: "user" }>;
export type AssistantMessage = Extract<AI.ModelMessage, { role: "assistant" }>;
export type ToolMessage = Extract<AI.ModelMessage, { role: "tool" }>;
export type ToolResultPart = ToolMessage["content"][number];

export interface ExtractedSystemAndMessages {
  systemParts: BridgeSystemPart[];
  systemHash: string;
  conversationMessages: AI.ModelMessage[];
}

export type TurnPlan =
  | {
      mode: "resume-tools";
      opencodeSessionId: string;
      previousAssistantMessageId: string;
      toolResults: BridgeToolResultItem[];
    }
  | {
      mode: "continue-session";
      opencodeSessionId: string;
      finalUserMessage: UserMessage;
    }
  | {
      mode: "import-and-resume-tools";
      staleSessionId?: string;
      allMessages: AI.ModelMessage[];
    }
  | {
      mode: "import-and-prompt";
      staleSessionId?: string;
      priorMessages: AI.ModelMessage[];
      finalUserMessage: UserMessage;
    }
  | {
      mode: "new-session";
      staleSessionId?: string;
      finalUserMessage: UserMessage;
    };

export interface ImportPayloadInput {
  projectID: string;
  workspaceDir: string;
  modelRef: { providerID: string; id: string; variant?: string };
  title: string;
  raycastSessionId?: string;
  messages: ReadonlyArray<AI.ModelMessage>;
  toWireToolName?: ReadonlyMap<string, string>;
  attachmentDeps?: AttachmentDeps;
  now?: number;
}

function sha256Hex(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function toJsonValue(value: unknown): JsonValue {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : toJsonValue(item)));
  }
  if (typeof value === "object") {
    const out: { [key: string]: JsonValue } = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = toJsonValue(v);
      }
    }
    return out;
  }
  return String(value);
}

function toJsonRecord(value: unknown): { [key: string]: JsonValue } {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return toJsonValue(value) as { [key: string]: JsonValue };
  }
  if (value === undefined) return {};
  return { value: toJsonValue(value) };
}

/**
 * Generates an OpenCode-compatible unique ID (`ses_...` / `msg_...`) based on timestamp + random bytes.
 */
export function makeOpenCodeId(prefix: "ses" | "msg", timestampMs: number = Date.now(), counter: number = 0): string {
  const timeHex = Math.max(0, Math.floor(timestampMs)).toString(16).padStart(12, "0").slice(-12);
  const randHex = randomBytes(5).toString("hex");
  const countHex = (counter & 0xff).toString(16).padStart(2, "0");
  return `${prefix}_${timeHex}${countHex}${randHex}`;
}

/**
 * Separates Raycast `request.system` + any `role: "system"` entries from `messages[]`,
 * adding a deterministic directive when `toolChoice === "required"`.
 */
export function extractSystemParts(
  requestSystem?: string,
  messages: ReadonlyArray<AI.ModelMessage> = [],
  toolChoice?: "auto" | "required",
  hasTools: boolean = false,
): ExtractedSystemAndMessages {
  const systemParts: BridgeSystemPart[] = [];
  if (typeof requestSystem === "string" && requestSystem.trim().length > 0) {
    systemParts.push({ type: "text", text: requestSystem });
  }

  const conversationMessages: AI.ModelMessage[] = [];
  for (const msg of messages) {
    if (msg.role === "system") {
      if (typeof msg.content === "string" && msg.content.trim().length > 0) {
        systemParts.push({ type: "text", text: msg.content });
      }
      continue;
    }
    conversationMessages.push(msg);
  }

  if (toolChoice === "required" && hasTools) {
    systemParts.push({
      type: "text",
      text: "You must call at least one of the available tools to answer this request.",
    });
  }

  return {
    systemParts,
    systemHash: sha256Hex(systemParts),
    conversationMessages,
  };
}

/**
 * Hashes an assistant turn consistently whether Raycast includes or omits reasoning blocks in later history.
 */
export function hashAssistantSummary(
  text: string,
  toolCalls: ReadonlyArray<{ id: string; toolName: string; input?: unknown }>,
): string {
  return sha256Hex({
    role: "assistant",
    text: text.trim(),
    toolCalls: toolCalls.map((c) => ({
      toolCallId: c.id,
      toolName: c.toolName,
      input: c.input ?? {},
    })),
  });
}

function summarizeUserContentPart(part: UserMessage["content"][number]): unknown {
  if (part.type === "text") {
    return { type: "text", text: part.text };
  }
  const data = part.data;
  if (typeof data === "string") {
    return { type: "file", mediaType: part.mediaType, hash: sha256Hex(data) };
  }
  if (data instanceof URL) {
    return { type: "file", mediaType: part.mediaType, url: data.toString() };
  }
  const buf =
    data instanceof ArrayBuffer ? Buffer.from(data) : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return {
    type: "file",
    mediaType: part.mediaType,
    digest: createHash("sha256").update(buf).digest("hex"),
  };
}

/**
 * Computes a deterministic structural hash for any message in `conversationMessages`.
 */
export function hashMessage(msg: AI.ModelMessage): string {
  if (msg.role === "system") {
    return sha256Hex({ role: "system", content: msg.content });
  }
  if (msg.role === "user") {
    return sha256Hex({
      role: "user",
      content: msg.content.map(summarizeUserContentPart),
    });
  }
  if (msg.role === "assistant") {
    const text = msg.content
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join("");
    const toolCalls = msg.content
      .filter((p): p is Extract<AssistantMessage["content"][number], { type: "tool-call" }> => p.type === "tool-call")
      .map((p) => ({
        id: p.toolCallId,
        toolName: p.toolName,
        input: p.input ?? {},
      }));
    return hashAssistantSummary(text, toolCalls);
  }
  return sha256Hex({
    role: "tool",
    content: msg.content.map((p) => ({
      toolCallId: p.toolCallId,
      toolName: p.toolName,
      output: p.output,
    })),
  });
}

function arraysEqual(a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function setsEqual(a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  if (setA.size !== b.length) return false;
  for (const item of b) {
    if (!setA.has(item)) return false;
  }
  return true;
}

/**
 * Chooses the optimal OpenCode execution strategy given Raycast's message list and persisted session state.
 */
export function planTurnExecution(
  conversationMessages: ReadonlyArray<AI.ModelMessage>,
  stored?: StoredSessionRecord,
): TurnPlan {
  if (conversationMessages.length === 0) {
    throw new OpenCodeModelsError("session_failed", "Raycast did not supply any conversation messages.");
  }

  const lastMessage = conversationMessages[conversationMessages.length - 1];

  if (lastMessage.role === "tool") {
    let firstTrailingToolIdx = conversationMessages.length - 1;
    while (firstTrailingToolIdx > 0 && conversationMessages[firstTrailingToolIdx - 1].role === "tool") {
      firstTrailingToolIdx--;
    }

    const trailingToolParts: ToolResultPart[] = [];
    for (let i = firstTrailingToolIdx; i < conversationMessages.length; i++) {
      const msg = conversationMessages[i] as ToolMessage;
      trailingToolParts.push(...msg.content);
    }

    const prefixBeforeAssistant =
      firstTrailingToolIdx > 0 && conversationMessages[firstTrailingToolIdx - 1].role === "assistant"
        ? conversationMessages.slice(0, firstTrailingToolIdx - 1)
        : conversationMessages.slice(0, firstTrailingToolIdx);

    const prefixHashes = prefixBeforeAssistant.map(hashMessage);
    const callIds = trailingToolParts.map((part) => part.toolCallId);

    if (
      stored &&
      stored.lastAssistantMessageId &&
      stored.pendingToolCallIds.length > 0 &&
      stored.prefixHashes &&
      arraysEqual(prefixHashes, stored.prefixHashes) &&
      setsEqual(callIds, stored.pendingToolCallIds)
    ) {
      const toolResults: BridgeToolResultItem[] = trailingToolParts.map((part) => {
        const normalized = normalizeToolResultOutput(part.output);
        return {
          toolCallId: part.toolCallId,
          content: normalized.content,
          isError: normalized.isError,
          errorText: normalized.errorText,
        };
      });
      return {
        mode: "resume-tools",
        opencodeSessionId: stored.opencodeSessionId,
        previousAssistantMessageId: stored.lastAssistantMessageId,
        toolResults,
      };
    }

    return {
      mode: "import-and-resume-tools",
      staleSessionId: stored?.opencodeSessionId,
      allMessages: [...conversationMessages],
    };
  }

  if (lastMessage.role !== "user") {
    throw new OpenCodeModelsError(
      "session_failed",
      `Expected final message role to be "user" or "tool", received "${lastMessage.role}".`,
    );
  }

  const priorMessages = conversationMessages.slice(0, -1);
  if (stored && stored.pendingToolCallIds.length === 0 && priorMessages.length === stored.messageHashes.length) {
    const priorHashes = priorMessages.map(hashMessage);
    if (arraysEqual(priorHashes, stored.messageHashes)) {
      return {
        mode: "continue-session",
        opencodeSessionId: stored.opencodeSessionId,
        finalUserMessage: lastMessage,
      };
    }
  }

  if (priorMessages.length === 0) {
    return {
      mode: "new-session",
      staleSessionId: stored?.opencodeSessionId,
      finalUserMessage: lastMessage,
    };
  }

  return {
    mode: "import-and-prompt",
    staleSessionId: stored?.opencodeSessionId,
    priorMessages,
    finalUserMessage: lastMessage,
  };
}

/**
 * Builds an OpenCode `experimental.session.import` payload with fresh unique IDs,
 * merging assistant tool-calls with subsequent Raycast `role: "tool"` outputs.
 */
export async function buildImportPayload(input: ImportPayloadInput): Promise<ExperimentalSessionImportInput> {
  const baseTime = input.now ?? Date.now();
  const sessionId = makeOpenCodeId("ses", baseTime, 0);
  const importedMessages: Array<Record<string, unknown>> = [];
  let seq = 1;

  for (let i = 0; i < input.messages.length; i++) {
    const msg = input.messages[i];
    const created = baseTime + seq++;
    const msgId = makeOpenCodeId("msg", baseTime, seq);

    if (msg.role === "system") {
      importedMessages.push({
        id: msgId,
        type: "system",
        time: { created },
        text: msg.content,
      });
      continue;
    }

    if (msg.role === "user") {
      const { text, files } = await extractUserPromptParts(msg.content, input.attachmentDeps);
      importedMessages.push({
        id: msgId,
        type: "user",
        time: { created },
        text: text || (files.length > 0 ? "Image attachment" : ""),
        ...(files.length > 0 ? { files } : {}),
      });
      continue;
    }

    if (msg.role === "assistant") {
      // Collect matching tool outputs from any immediately following role="tool" messages
      const toolResultsByCallId = new Map<string, ToolResultPart>();
      let lookahead = i + 1;
      while (lookahead < input.messages.length && input.messages[lookahead].role === "tool") {
        const toolMsg = input.messages[lookahead] as ToolMessage;
        for (const resultPart of toolMsg.content) {
          toolResultsByCallId.set(resultPart.toolCallId, resultPart);
        }
        lookahead++;
      }
      i = lookahead - 1;

      const content: Array<Record<string, unknown>> = [];
      let hasToolCalls = false;

      for (const part of msg.content) {
        if (part.type === "reasoning") {
          if (part.text.trim().length > 0) {
            content.push({ type: "reasoning", text: part.text });
          }
          continue;
        }
        if (part.type === "text") {
          content.push({ type: "text", text: part.text });
          continue;
        }
        if (part.type === "tool-call") {
          hasToolCalls = true;
          const wireToolName = input.toWireToolName?.get(part.toolName) ?? part.toolName;
          const matchedResult = toolResultsByCallId.get(part.toolCallId);
          const normalized = matchedResult
            ? normalizeToolResultOutput(matchedResult.output)
            : { isError: false, content: [{ type: "text" as const, text: "(tool result not provided)" }] };

          content.push({
            type: "tool",
            id: part.toolCallId,
            name: wireToolName,
            executed: false,
            state: normalized.isError
              ? {
                  status: "error",
                  input: toJsonRecord(part.input),
                  error: {
                    type: "tool.error",
                    message: normalized.errorText ?? "Tool execution failed",
                  },
                  content: normalized.content,
                }
              : {
                  status: "completed",
                  input: toJsonRecord(part.input),
                  content: normalized.content,
                },
            time: {
              created,
              completed: created,
            },
          });
        }
      }

      if (content.length === 0) {
        content.push({ type: "text", text: "" });
      }

      importedMessages.push({
        id: msgId,
        type: "assistant",
        agent: "build",
        model: input.modelRef,
        content,
        finish: hasToolCalls ? "tool-calls" : "stop",
        cost: 0,
        tokens: {
          input: 0,
          output: 0,
          reasoning: 0,
          cache: { read: 0, write: 0 },
        },
        time: {
          created,
          completed: created,
        },
      });
      continue;
    }

    // Standalone role="tool" message without preceding assistant message: represent as completed synthetic summary
    const toolText = (msg as ToolMessage).content
      .map(
        (p) =>
          `${p.toolName}: ${normalizeToolResultOutput(p.output)
            .content.map((c) => c.text)
            .join(" ")}`,
      )
      .join("\n");
    importedMessages.push({
      id: msgId,
      type: "user",
      time: { created },
      text: toolText || "(tool result)",
    });
  }

  return {
    info: {
      id: sessionId,
      projectID: input.projectID,
      model: input.modelRef,
      cost: 0,
      tokens: {
        input: 0,
        output: 0,
        reasoning: 0,
        cache: { read: 0, write: 0 },
      },
      outcome: "succeeded",
      time: {
        created: baseTime,
        updated: baseTime + seq,
      },
      title: input.title,
      metadata: input.raycastSessionId
        ? { source: RAYCAST_SESSION_SOURCE, raycastSessionId: input.raycastSessionId }
        : { source: RAYCAST_SESSION_SOURCE },
      permissions: [
        { action: "*", resource: "*", effect: "deny" },
        { action: "rc_*", resource: "*", effect: "allow" },
      ],
      location: { directory: input.workspaceDir },
    },
    messages: importedMessages as JsonValue[],
    location: { directory: input.workspaceDir },
  };
}

async function listRaycastWorkspaceSessions(client: OpenCodeClient, workspaceDir: string): Promise<SessionInfo[]> {
  const [activeRes, archivedRes] = await Promise.all([
    client.session.list({ directory: workspaceDir, archived: false, limit: 100 }).catch(() => ({ data: [] })),
    client.session.list({ directory: workspaceDir, archived: true, limit: 100 }).catch(() => ({ data: [] })),
  ]);

  const byId = new Map<string, SessionInfo>();
  for (const s of [...activeRes.data, ...archivedRes.data]) {
    if (s.metadata?.source === RAYCAST_SESSION_SOURCE) {
      byId.set(s.id, s);
    }
  }
  return [...byId.values()];
}

/**
 * Deletes expired (> 24h) or overflow (> 50) Raycast-created sessions in OpenCode and prunes LocalStorage.
 */
export async function cleanupExpiredSessions(
  client: OpenCodeClient,
  storage: StorageAdapter,
  workspaceDir: string,
  now: number = Date.now(),
  bridge?: Pick<BridgeRpcClient, "cleanupSession">,
): Promise<number> {
  const bridgeClient = bridge ?? createBridgeRpcClient(client, workspaceDir);
  const sessions = await listRaycastWorkspaceSessions(client, workspaceDir);
  sessions.sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0));

  const cutoff = now - SESSION_MAX_AGE_MS;
  const toRemove: SessionInfo[] = [];

  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    const updated = s.time?.updated ?? s.time?.created ?? 0;
    if (i >= SESSION_MAX_COUNT || updated < cutoff) {
      toRemove.push(s);
    }
  }

  let removedCount = 0;
  const removedIds = new Set<string>();
  const cleanedBridgeIds = new Set<string>();
  for (const s of toRemove) {
    try {
      await bridgeClient.cleanupSession(s.id).catch(() => {});
      cleanedBridgeIds.add(s.id);
      await client.session.remove({ sessionID: s.id });
      removedIds.add(s.id);
      removedCount++;
    } catch {
      // Ignore individual cleanup errors
    }
  }

  const storedMap = await loadSessionMap(storage);
  for (const [rcId, rec] of Object.entries(storedMap)) {
    if (removedIds.has(rec.opencodeSessionId) || rec.lastUsedAt < cutoff) {
      if (!cleanedBridgeIds.has(rec.opencodeSessionId)) {
        await bridgeClient.cleanupSession(rec.opencodeSessionId).catch(() => {});
        cleanedBridgeIds.add(rec.opencodeSessionId);
      }
      await deleteStoredSession(storage, rcId);
    }
  }
  await setLastGcTimestamp(storage, now);
  return removedCount;
}

/**
 * Deletes all Raycast-managed sessions inside the isolated OpenCode workspace and clears session mappings.
 */
export async function cleanupAllRaycastSessions(
  client: OpenCodeClient,
  storage: StorageAdapter,
  workspaceDir: string,
  bridge?: Pick<BridgeRpcClient, "cleanupSession">,
): Promise<number> {
  const bridgeClient = bridge ?? createBridgeRpcClient(client, workspaceDir);
  const sessions = await listRaycastWorkspaceSessions(client, workspaceDir);
  let removed = 0;
  const cleanedBridgeIds = new Set<string>();
  for (const s of sessions) {
    try {
      await bridgeClient.cleanupSession(s.id).catch(() => {});
      cleanedBridgeIds.add(s.id);
      await client.session.remove({ sessionID: s.id });
      removed++;
    } catch {
      // Continue deleting remaining sessions
    }
  }
  const storedMap = await loadSessionMap(storage);
  for (const rec of Object.values(storedMap)) {
    if (!cleanedBridgeIds.has(rec.opencodeSessionId)) {
      await bridgeClient.cleanupSession(rec.opencodeSessionId).catch(() => {});
      cleanedBridgeIds.add(rec.opencodeSessionId);
    }
  }
  await clearStoredSessions(storage);
  await setLastGcTimestamp(storage, Date.now());
  return removed;
}
