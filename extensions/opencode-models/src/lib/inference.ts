import type { AI } from "@raycast/api";
import type { OpenCodeClient, OpenCodeEvent, TokenUsageInfo } from "@opencode/client";
import { extractUserPromptParts, type AttachmentDeps } from "./attachments.ts";
import { parseModelId } from "./catalog.ts";
import { createBridgeRpcClient, createOpenCodeClient, type BridgeRpcClient } from "./client.ts";
import { formatOpenCodeError, isSessionNotFoundError, OpenCodeModelsError } from "./errors.ts";
import {
  buildImportPayload,
  cleanupExpiredSessions,
  extractSystemParts,
  GC_INTERVAL_MS,
  hashAssistantSummary,
  hashMessage,
  planTurnExecution,
  RAYCAST_SESSION_SOURCE,
  type TurnPlan,
} from "./history.ts";
import { connectToOpenCodeService, type OpenCodePreferences, type ServiceConnection } from "./service.ts";
import {
  getCachedProjectId,
  getLastGcTimestamp,
  getStoredSession,
  setCachedProjectId,
  upsertStoredSession,
  type StorageAdapter,
  type StoredSessionRecord,
} from "./storage.ts";
import { prepareToolDefinitions, restoreToolName } from "./tools.ts";
import { ensureWorkspace } from "./workspace.ts";

export interface InferenceDeps {
  preferences: OpenCodePreferences;
  supportPath: string;
  storage: StorageAdapter;
  connectService?: (prefs: OpenCodePreferences) => Promise<ServiceConnection>;
  ensureWorkspaceDir?: (supportPath: string) => Promise<{ workspaceDir: string }>;
  makeClient?: (connection: ServiceConnection) => OpenCodeClient;
  makeBridge?: (client: OpenCodeClient, workspaceDir: string) => BridgeRpcClient;
  attachmentDeps?: AttachmentDeps;
  now?: () => number;
}

interface EmittedToolCall {
  id: string;
  toolName: string;
  input: unknown;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mapFinishReason(finish: string | undefined): Extract<AI.ModelStreamPart, { type: "finish" }>["finishReason"] {
  switch (finish) {
    case "stop":
    case "length":
    case "content-filter":
    case "tool-calls":
    case "error":
      return finish;
    default:
      return "other";
  }
}

function mapTotalUsage(
  tokens: TokenUsageInfo | undefined,
): Extract<AI.ModelStreamPart, { type: "finish" }>["totalUsage"] {
  if (!tokens) return undefined;
  const inputTokens = tokens.input + (tokens.cache?.read ?? 0) + (tokens.cache?.write ?? 0);
  const outputTokens = tokens.output + (tokens.reasoning ?? 0);
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
  };
}

async function resolveProjectId(
  client: OpenCodeClient,
  storage: StorageAdapter,
  workspaceDir: string,
  modelRef: { providerID: string; id: string; variant?: string },
): Promise<string> {
  const cached = await getCachedProjectId(storage, workspaceDir);
  if (cached) return cached;

  const projects = await client.project.list().catch(() => []);
  const matched = projects.find(
    (p) => p.canonical === workspaceDir || (Array.isArray(p.sandboxes) && p.sandboxes.includes(workspaceDir)),
  );
  if (matched) {
    await setCachedProjectId(storage, workspaceDir, matched.id);
    return matched.id;
  }

  // Create and immediately remove a temporary probe session to resolve OpenCode's assigned projectID
  const probe = await client.session.create({
    title: "Raycast Project Probe",
    model: modelRef,
    location: { directory: workspaceDir },
    metadata: { source: RAYCAST_SESSION_SOURCE, ephemeral: true },
  });
  await client.session.remove({ sessionID: probe.id }).catch(() => {});
  await setCachedProjectId(storage, workspaceDir, probe.projectID);
  return probe.projectID;
}

async function subscribeUntilConnected(
  client: OpenCodeClient,
  signal: AbortSignal,
): Promise<AsyncIterator<OpenCodeEvent>> {
  const stream = client.event.subscribe({ signal });
  const iterator = stream[Symbol.asyncIterator]();

  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const nextPromise = iterator.next();
    const res = await Promise.race([
      nextPromise,
      delay(Math.max(50, deadline - Date.now())).then(() => ({ timeout: true as const })),
    ]);
    if ("timeout" in res) {
      break;
    }
    if (res.done || res.value.type === "server.connected") {
      return iterator;
    }
  }
  return iterator;
}

async function hasAllPendingCalls(
  bridge: BridgeRpcClient,
  sessionID: string,
  expectedCallIds: ReadonlyArray<string>,
): Promise<boolean> {
  let pending = await bridge.getPendingCalls(sessionID).catch(() => ({ callIds: [] as string[] }));
  if (expectedCallIds.every((id) => pending.callIds.includes(id))) {
    return true;
  }
  await delay(150);
  pending = await bridge.getPendingCalls(sessionID).catch(() => ({ callIds: [] as string[] }));
  return expectedCallIds.every((id) => pending.callIds.includes(id));
}

function getEventSessionId(ev: OpenCodeEvent): string | undefined {
  const data =
    "data" in ev && ev.data && typeof ev.data === "object" ? (ev.data as Record<string, unknown>) : undefined;
  return typeof data?.sessionID === "string" ? data.sessionID : undefined;
}

/**
 * Pure Raycast `streamCompletion` orchestrator backed by OpenCode v2 SSE, session reuse,
 * prompt caching, and live-parked client-executed tools via RPC.
 */
export async function* streamOpenCodeCompletion(
  model: AI.RegisteredModel,
  request: AI.ModelRequest,
  deps: InferenceDeps,
): AsyncGenerator<AI.ModelStreamPart> {
  const nowFn = deps.now ?? Date.now;
  const connectFn = deps.connectService ?? connectToOpenCodeService;
  const workspaceFn = deps.ensureWorkspaceDir ?? ensureWorkspace;
  const makeClientFn = deps.makeClient ?? createOpenCodeClient;
  const makeBridgeFn = deps.makeBridge ?? createBridgeRpcClient;

  const parsedModel = parseModelId(model.id);
  const variant = request.providerOptions?.raycast?.reasoningEffort?.trim() || undefined;
  const modelRef: { providerID: string; id: string; variant?: string } = variant
    ? { ...parsedModel, variant }
    : parsedModel;
  const modelKey = `${parsedModel.providerID}/${parsedModel.id}`;

  const rawMessages = request.messages ?? [];
  const preparedTools = prepareToolDefinitions(request.tools);
  const { systemParts, systemHash, conversationMessages } = extractSystemParts(
    request.system,
    rawMessages,
    request.toolChoice,
    preparedTools.tools.length > 0,
  );
  const temperature = model.capabilities?.temperature?.supported ? request.temperature : undefined;

  const connection = await connectFn(deps.preferences);
  const { workspaceDir } = await workspaceFn(deps.supportPath);
  const client = makeClientFn(connection);
  const bridge = makeBridgeFn(client, workspaceDir);

  const ready = await bridge.waitForReady();
  if (!ready.ready) {
    yield {
      type: "error",
      error: new OpenCodeModelsError("bridge_unavailable", ready.reason, {
        hint: "If connecting to a remote OpenCode Server URL, custom tool execution and system prompt overrides require a local workspace.",
      }),
    };
    return;
  }

  const raycastSessionId = request.providerOptions?.raycast?.sessionId?.trim() || undefined;
  const isEphemeral = !raycastSessionId;
  const storedRecord = raycastSessionId ? await getStoredSession(deps.storage, raycastSessionId) : undefined;
  let plan: TurnPlan = planTurnExecution(conversationMessages, storedRecord);

  let activeSessionId: string | undefined;
  let staleSessionToDelete: string | undefined = "staleSessionId" in plan ? plan.staleSessionId : undefined;
  const ignoreAssistantMessageIds = new Set<string>();
  const sseAbort = new AbortController();
  let waitingForToolResults = false;
  let completedNormally = false;

  const setupImportedSession = async (priorMessages: ReadonlyArray<AI.ModelMessage>): Promise<string> => {
    const projectID = await resolveProjectId(client, deps.storage, workspaceDir, modelRef);
    const importPayload = await buildImportPayload({
      projectID,
      workspaceDir,
      modelRef,
      title: "Raycast AI Chat",
      raycastSessionId,
      messages: priorMessages,
      toWireToolName: preparedTools.toWire,
      attachmentDeps: deps.attachmentDeps,
      now: nowFn(),
    });
    const imported = await client.experimental.session.import(importPayload);
    await setCachedProjectId(storageProjectKey(deps.storage), workspaceDir, imported.projectID).catch(() => {});
    return imported.id;
  };

  // Helper closure avoiding extra wrapper
  function storageProjectKey(storage: StorageAdapter): StorageAdapter {
    return storage;
  }

  const prepareAndSubscribe = async (sessionID: string): Promise<AsyncIterator<OpenCodeEvent>> => {
    await bridge.prepareTurn({
      sessionID,
      systemParts,
      temperature,
      toolChoice: request.toolChoice,
      tools: preparedTools.tools,
    });
    return subscribeUntilConnected(client, sseAbort.signal);
  };

  try {
    let iterator: AsyncIterator<OpenCodeEvent> | undefined;

    if (plan.mode === "resume-tools") {
      const stillParked = await hasAllPendingCalls(
        bridge,
        plan.opencodeSessionId,
        plan.toolResults.map((r) => r.toolCallId),
      );
      if (stillParked) {
        activeSessionId = plan.opencodeSessionId;
        ignoreAssistantMessageIds.add(plan.previousAssistantMessageId);
        iterator = await prepareAndSubscribe(activeSessionId);
        await bridge.submitToolResults({
          sessionID: activeSessionId,
          results: plan.toolResults,
        });
      } else {
        staleSessionToDelete = plan.opencodeSessionId;
        plan = {
          mode: "import-and-resume-tools",
          staleSessionId: plan.opencodeSessionId,
          allMessages: conversationMessages,
        };
      }
    }

    if (plan.mode === "continue-session") {
      try {
        await bridge.cancelPending(plan.opencodeSessionId, "Superseded by follow-up user turn").catch(() => {});
        if (storedRecord && (storedRecord.modelKey !== modelKey || storedRecord.variant !== modelRef.variant)) {
          await client.session.switchModel({
            sessionID: plan.opencodeSessionId,
            model: modelRef,
          });
        }
        const promptParts = await extractUserPromptParts(plan.finalUserMessage.content, deps.attachmentDeps);
        iterator = await prepareAndSubscribe(plan.opencodeSessionId);
        await client.session.prompt({
          sessionID: plan.opencodeSessionId,
          text: promptParts.text || (promptParts.files.length > 0 ? "Please inspect the attached file." : ""),
          files: promptParts.files.length > 0 ? promptParts.files : undefined,
        });
        activeSessionId = plan.opencodeSessionId;
      } catch (err) {
        if (!isSessionNotFoundError(err)) {
          throw err;
        }
        staleSessionToDelete = plan.opencodeSessionId;
        plan = {
          mode: "import-and-prompt",
          staleSessionId: plan.opencodeSessionId,
          priorMessages: conversationMessages.slice(0, -1),
          finalUserMessage: plan.finalUserMessage,
        };
      }
    }

    if (plan.mode === "new-session") {
      const created = await client.session.create({
        title: "Raycast AI Chat",
        model: modelRef,
        location: { directory: workspaceDir },
        metadata: raycastSessionId
          ? { source: RAYCAST_SESSION_SOURCE, raycastSessionId }
          : { source: RAYCAST_SESSION_SOURCE, ephemeral: true },
        permissions: [
          { action: "*", resource: "*", effect: "deny" },
          { action: "rc_*", resource: "*", effect: "allow" },
        ],
      });
      await setCachedProjectId(deps.storage, workspaceDir, created.projectID);
      activeSessionId = created.id;
      const promptParts = await extractUserPromptParts(plan.finalUserMessage.content, deps.attachmentDeps);
      iterator = await prepareAndSubscribe(activeSessionId);
      await client.session.prompt({
        sessionID: activeSessionId,
        text: promptParts.text || (promptParts.files.length > 0 ? "Please inspect the attached file." : ""),
        files: promptParts.files.length > 0 ? promptParts.files : undefined,
      });
    } else if (plan.mode === "import-and-prompt") {
      activeSessionId = await setupImportedSession(plan.priorMessages);
      const promptParts = await extractUserPromptParts(plan.finalUserMessage.content, deps.attachmentDeps);
      iterator = await prepareAndSubscribe(activeSessionId);
      await client.session.prompt({
        sessionID: activeSessionId,
        text: promptParts.text || (promptParts.files.length > 0 ? "Please inspect the attached file." : ""),
        files: promptParts.files.length > 0 ? promptParts.files : undefined,
      });
    } else if (plan.mode === "import-and-resume-tools") {
      activeSessionId = await setupImportedSession(plan.allMessages);
      iterator = await prepareAndSubscribe(activeSessionId);
      await client.session.synthetic({
        sessionID: activeSessionId,
        text: "Continue responding based on the completed tool results in the conversation above.",
        resume: true,
      });
    }

    if (!activeSessionId || !iterator) {
      throw new OpenCodeModelsError("session_failed", "Failed to initialize an OpenCode streaming session.");
    }

    let activeAssistantMessageId: string | undefined;
    let streamedText = "";
    const toolNameByCallId = new Map<string, string>();
    const emittedToolCalls: EmittedToolCall[] = [];
    let lastFinish: string | undefined;
    let lastTokens: TokenUsageInfo | undefined;

    while (true) {
      const { done, value: ev } = await iterator.next();
      if (done) break;
      if (getEventSessionId(ev) !== activeSessionId) continue;

      const data = "data" in ev && ev.data && typeof ev.data === "object" ? (ev.data as Record<string, unknown>) : {};
      const assistantMessageId = typeof data.assistantMessageID === "string" ? data.assistantMessageID : undefined;
      if (assistantMessageId && ignoreAssistantMessageIds.has(assistantMessageId)) {
        continue;
      }
      if (assistantMessageId) {
        activeAssistantMessageId = assistantMessageId;
      }

      switch (ev.type) {
        case "session.reasoning.started": {
          const ordinal = typeof data.ordinal === "number" ? data.ordinal : 0;
          yield { type: "reasoning-start", id: `reasoning-${assistantMessageId ?? "0"}-${ordinal}` };
          break;
        }
        case "session.reasoning.delta": {
          const ordinal = typeof data.ordinal === "number" ? data.ordinal : 0;
          const delta = typeof data.delta === "string" ? data.delta : "";
          if (delta.length > 0) {
            yield {
              type: "reasoning-delta",
              id: `reasoning-${assistantMessageId ?? "0"}-${ordinal}`,
              text: delta,
            };
          }
          break;
        }
        case "session.reasoning.ended": {
          const ordinal = typeof data.ordinal === "number" ? data.ordinal : 0;
          yield { type: "reasoning-end", id: `reasoning-${assistantMessageId ?? "0"}-${ordinal}` };
          break;
        }
        case "session.text.started": {
          const ordinal = typeof data.ordinal === "number" ? data.ordinal : 0;
          yield { type: "text-start", id: `text-${assistantMessageId ?? "0"}-${ordinal}` };
          break;
        }
        case "session.text.delta": {
          const ordinal = typeof data.ordinal === "number" ? data.ordinal : 0;
          const delta = typeof data.delta === "string" ? data.delta : "";
          if (delta.length > 0) {
            streamedText += delta;
            yield {
              type: "text-delta",
              id: `text-${assistantMessageId ?? "0"}-${ordinal}`,
              text: delta,
            };
          }
          break;
        }
        case "session.text.ended": {
          const ordinal = typeof data.ordinal === "number" ? data.ordinal : 0;
          yield { type: "text-end", id: `text-${assistantMessageId ?? "0"}-${ordinal}` };
          break;
        }
        case "session.tool.input.started": {
          const id = typeof data.id === "string" ? data.id : "";
          const wireName = typeof data.name === "string" ? data.name : id;
          const toolName = restoreToolName(wireName, preparedTools.fromWire);
          if (id) {
            toolNameByCallId.set(id, toolName);
            yield { type: "tool-input-start", id, toolName };
          }
          break;
        }
        case "session.tool.input.delta": {
          const id = typeof data.id === "string" ? data.id : "";
          const delta = typeof data.delta === "string" ? data.delta : "";
          if (id && delta.length > 0) {
            yield { type: "tool-input-delta", id, delta };
          }
          break;
        }
        case "session.tool.input.ended": {
          const id = typeof data.id === "string" ? data.id : "";
          if (id) {
            yield { type: "tool-input-end", id };
          }
          break;
        }
        case "session.tool.called": {
          const id = typeof data.id === "string" ? data.id : "";
          const toolName = toolNameByCallId.get(id) ?? id;
          const toolInput = data.input ?? {};
          if (id) {
            emittedToolCalls.push({ id, toolName, input: toolInput });
            yield {
              type: "tool-call",
              toolCallId: id,
              toolName,
              input: toolInput,
            };
          }
          break;
        }
        case "session.step.streamed": {
          if (emittedToolCalls.length > 0) {
            waitingForToolResults = true;
            if (raycastSessionId && activeAssistantMessageId) {
              const record: StoredSessionRecord = {
                opencodeSessionId: activeSessionId,
                modelKey,
                variant: modelRef.variant,
                systemHash,
                messageHashes: conversationMessages.map(hashMessage),
                prefixHashes: conversationMessages.map(hashMessage),
                pendingToolCallIds: emittedToolCalls.map((c) => c.id),
                lastAssistantMessageId: activeAssistantMessageId,
                lastUsedAt: nowFn(),
              };
              await upsertStoredSession(deps.storage, raycastSessionId, record);
            }
            yield {
              type: "finish",
              finishReason: "tool-calls",
              totalUsage: mapTotalUsage(lastTokens),
            };
            return;
          }
          break;
        }
        case "session.step.ended": {
          if (typeof data.finish === "string") {
            lastFinish = data.finish;
          }
          if (data.tokens && typeof data.tokens === "object") {
            lastTokens = data.tokens as TokenUsageInfo;
          }
          break;
        }
        case "session.step.failed": {
          if (data.tokens && typeof data.tokens === "object") {
            lastTokens = data.tokens as TokenUsageInfo;
          }
          break;
        }
        case "session.execution.succeeded": {
          completedNormally = true;
          if (raycastSessionId) {
            const assistantHash = hashAssistantSummary(streamedText, emittedToolCalls);
            const record: StoredSessionRecord = {
              opencodeSessionId: activeSessionId,
              modelKey,
              variant: modelRef.variant,
              systemHash,
              messageHashes: [...conversationMessages.map(hashMessage), assistantHash],
              pendingToolCallIds: [],
              lastAssistantMessageId: activeAssistantMessageId,
              lastUsedAt: nowFn(),
            };
            await upsertStoredSession(deps.storage, raycastSessionId, record);
          }
          yield {
            type: "finish",
            finishReason: mapFinishReason(lastFinish ?? "stop"),
            totalUsage: mapTotalUsage(lastTokens),
          };
          return;
        }
        case "session.execution.failed": {
          completedNormally = true;
          yield {
            type: "error",
            error: new Error(formatOpenCodeError(data.error)),
          };
          return;
        }
        case "session.execution.interrupted": {
          completedNormally = true;
          yield {
            type: "abort",
            reason: data.reason,
          };
          return;
        }
        default:
          break;
      }
    }
  } finally {
    sseAbort.abort();

    if (staleSessionToDelete && staleSessionToDelete !== activeSessionId) {
      await bridge.cleanupSession(staleSessionToDelete).catch(() => {});
      await client.session.remove({ sessionID: staleSessionToDelete }).catch(() => {});
    }

    if (activeSessionId && !waitingForToolResults) {
      if (!completedNormally) {
        await bridge.cancelPending(activeSessionId, "Request aborted by Raycast").catch(() => {});
        await client.session.interrupt({ sessionID: activeSessionId }).catch(() => {});
      }

      if (isEphemeral) {
        await bridge.cleanupSession(activeSessionId).catch(() => {});
        await client.session.remove({ sessionID: activeSessionId }).catch(() => {});
      } else {
        await client.session.update({ sessionID: activeSessionId, archived: true }).catch(() => {});
        const now = nowFn();
        const lastGc = await getLastGcTimestamp(deps.storage).catch(() => 0);
        if (now - lastGc >= GC_INTERVAL_MS) {
          void cleanupExpiredSessions(client, deps.storage, workspaceDir, now, bridge).catch(() => {});
        }
      }
    }
  }
}
