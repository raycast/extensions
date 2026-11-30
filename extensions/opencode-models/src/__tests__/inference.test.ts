import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AI } from "@raycast/api";
import type { OpenCodeClient, OpenCodeEvent } from "@opencode/client";
import type { BridgeRpcClient } from "../lib/client.ts";
import { streamOpenCodeCompletion } from "../lib/inference.ts";
import { createMemoryStorage, getStoredSession, type StoredSessionRecord } from "../lib/storage.ts";

const TEST_MODEL: AI.RegisteredModel = {
  id: "github-copilot/claude-haiku-4.5",
  title: "Claude Haiku 4.5 (GitHub Copilot)",
  capabilities: {
    systemMessage: { supported: true },
    streaming: { supported: true },
    temperature: { supported: true },
    tools: { supported: true },
  },
};

function makeRequest(overrides: Partial<AI.ModelRequest> = {}): AI.ModelRequest {
  return {
    system: "You are Raycast AI.",
    messages: [{ role: "user", content: [{ type: "text", text: "Hello" }] }],
    providerOptions: {
      raycast: {
        locale: "en_GB",
        currentDate: "2026-11-30",
        sessionId: "rc_chat_1",
      },
    },
    ...overrides,
  };
}

function makeFakeHarness() {
  let sessionCounter = 0;
  const createdSessions: Array<Record<string, unknown>> = [];
  const switchedModels: Array<Record<string, unknown>> = [];
  const prompts: Array<Record<string, unknown>> = [];
  const syntheticCalls: Array<Record<string, unknown>> = [];
  const importedCalls: Array<Record<string, unknown>> = [];
  const interruptedIds: string[] = [];
  const archivedIds: string[] = [];
  const removedIds: string[] = [];
  const cancelledIds: string[] = [];
  const submittedToolResults: Array<Record<string, unknown>> = [];

  let nextStreamEvents: OpenCodeEvent[] = [];
  let pendingCallIds: string[] = [];
  let sessionNotFoundOnNextPrompt = false;
  let bridgeReady: { ready: true; version: number } | { ready: false; reason: string } = {
    ready: true,
    version: 1,
  };

  const client = {
    event: {
      subscribe: () => {
        const events = [...nextStreamEvents];
        return {
          async *[Symbol.asyncIterator]() {
            yield { id: "e0", type: "server.connected", data: {} } as unknown as OpenCodeEvent;
            for (const ev of events) {
              yield ev;
            }
          },
        };
      },
    },
    project: {
      list: async () => [{ id: "proj_ws", canonical: "/tmp/rc-ws", sandboxes: [] }],
    },
    session: {
      create: async (input: Record<string, unknown>) => {
        sessionCounter++;
        createdSessions.push(input);
        return {
          id: `ses_${sessionCounter}`,
          projectID: "proj_ws",
          location: { directory: "/tmp/rc-ws" },
        };
      },
      switchModel: async (input: Record<string, unknown>) => {
        switchedModels.push(input);
      },
      prompt: async (input: Record<string, unknown>) => {
        if (sessionNotFoundOnNextPrompt) {
          sessionNotFoundOnNextPrompt = false;
          throw { _tag: "SessionNotFoundError", status: 404, message: "Session not found" };
        }
        prompts.push(input);
      },
      synthetic: async (input: Record<string, unknown>) => {
        syntheticCalls.push(input);
      },
      interrupt: async ({ sessionID }: { sessionID: string }) => {
        interruptedIds.push(sessionID);
        return { interrupted: true };
      },
      update: async ({ sessionID, archived }: { sessionID: string; archived?: boolean }) => {
        if (archived) archivedIds.push(sessionID);
      },
      remove: async ({ sessionID }: { sessionID: string }) => {
        removedIds.push(sessionID);
      },
      list: async () => ({ data: [], cursor: {} }),
    },
    experimental: {
      session: {
        import: async (input: Record<string, unknown>) => {
          sessionCounter++;
          importedCalls.push(input);
          return {
            id: `ses_imp_${sessionCounter}`,
            projectID: "proj_ws",
            location: { directory: "/tmp/rc-ws" },
          };
        },
      },
    },
  } as unknown as OpenCodeClient;

  const bridge: BridgeRpcClient = {
    ping: async () => ({ ok: true, version: 1, location: "/tmp/rc-ws" }),
    waitForReady: async () => bridgeReady,
    prepareTurn: async () => ({ ok: true, reloaded: false, toolCount: 0 }),
    getPendingCalls: async () => ({ callIds: [...pendingCallIds] }),
    submitToolResults: async (input) => {
      submittedToolResults.push(input as unknown as Record<string, unknown>);
      pendingCallIds = [];
      return { resolved: input.results.length, missing: [] };
    },
    cancelPending: async (sessionID) => {
      cancelledIds.push(sessionID);
      pendingCallIds = [];
      return { ok: true };
    },
    cleanupSession: async () => ({ ok: true }),
  };

  async function collect(model: AI.RegisteredModel, req: AI.ModelRequest, storage = createMemoryStorage()) {
    const parts: AI.ModelStreamPart[] = [];
    for await (const part of streamOpenCodeCompletion(model, req, {
      preferences: {},
      supportPath: "/tmp",
      storage,
      connectService: async () => ({
        endpoint: { url: "http://127.0.0.1:49999" },
        info: { version: "2.3.2", pid: 1 },
        isCustomServer: false,
      }),
      ensureWorkspaceDir: async () => ({ workspaceDir: "/tmp/rc-ws" }),
      makeClient: () => client,
      makeBridge: () => bridge,
    })) {
      parts.push(part);
    }
    return { parts, storage };
  }

  return {
    createdSessions,
    switchedModels,
    prompts,
    syntheticCalls,
    importedCalls,
    interruptedIds,
    archivedIds,
    removedIds,
    cancelledIds,
    submittedToolResults,
    setNextEvents(events: OpenCodeEvent[]) {
      nextStreamEvents = events;
    },
    setPendingCallIds(ids: string[]) {
      pendingCallIds = ids;
    },
    setSessionNotFoundOnNextPrompt(val: boolean) {
      sessionNotFoundOnNextPrompt = val;
    },
    setBridgeReady(res: { ready: true; version: number } | { ready: false; reason: string }) {
      bridgeReady = res;
    },
    collect,
    makeDeps(storage = createMemoryStorage()) {
      return {
        preferences: {},
        supportPath: "/tmp",
        storage,
        connectService: async () => ({
          endpoint: { url: "http://127.0.0.1:49999" },
          info: { version: "2.3.2", pid: 1 },
          isCustomServer: false,
        }),
        ensureWorkspaceDir: async () => ({ workspaceDir: "/tmp/rc-ws" }),
        makeClient: () => client,
        makeBridge: () => bridge,
      };
    },
  };
}

describe("streamOpenCodeCompletion", () => {
  it("streams text and reasoning, filters other sessions, and archives persistent session on finish", async () => {
    const h = makeFakeHarness();
    h.setNextEvents([
      {
        id: "e_other",
        created: 1,
        type: "session.text.delta",
        data: { sessionID: "ses_other", assistantMessageID: "m_other", ordinal: 0, delta: "NOISE" },
      } as OpenCodeEvent,
      {
        id: "e1",
        created: 2,
        type: "session.reasoning.delta",
        data: { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "Thinking..." },
      } as OpenCodeEvent,
      {
        id: "e2",
        created: 3,
        type: "session.text.delta",
        data: { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "Hello " },
      } as OpenCodeEvent,
      {
        id: "e3",
        created: 4,
        type: "session.text.delta",
        data: { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "Eleanor!" },
      } as OpenCodeEvent,
      {
        id: "e4",
        created: 5,
        type: "session.step.ended",
        data: {
          sessionID: "ses_1",
          assistantMessageID: "msg_1",
          finish: "stop",
          cost: 0,
          tokens: { input: 5, output: 10, reasoning: 2, cache: { read: 1000, write: 100 } },
        },
      } as OpenCodeEvent,
      {
        id: "e5",
        created: 6,
        type: "session.execution.succeeded",
        data: { sessionID: "ses_1" },
      } as OpenCodeEvent,
    ]);

    const { parts, storage } = await h.collect(TEST_MODEL, makeRequest());
    assert.deepEqual(
      parts.map((p) => p.type),
      ["reasoning-delta", "text-delta", "text-delta", "finish"],
    );
    const finish = parts[3] as Extract<AI.ModelStreamPart, { type: "finish" }>;
    assert.equal(finish.finishReason, "stop");
    assert.deepEqual(finish.totalUsage, { inputTokens: 1105, outputTokens: 12, totalTokens: 1117 });
    assert.deepEqual(h.archivedIds, ["ses_1"]);
    const stored = await getStoredSession(storage, "rc_chat_1");
    assert.equal(stored?.opencodeSessionId, "ses_1");
  });

  it("handles parallel client-executed tool calling across Turn 1 and Turn 2 with live session reuse", async () => {
    const h = makeFakeHarness();
    const storage = createMemoryStorage();
    const longTool = "very_long_extension_tool_name_that_exceeds_sixty_four_characters_definitely";

    const { prepareToolDefinitions } = await import("../lib/tools.ts");
    const prep = prepareToolDefinitions({ [longTool]: { description: "Long" } });
    const exactWire = prep.toWire.get(longTool)!;
    h.setNextEvents([
      {
        id: "t1",
        created: 1,
        type: "session.tool.input.started",
        data: { sessionID: "ses_1", assistantMessageID: "msg_1", id: "call_1", name: exactWire },
      } as unknown as OpenCodeEvent,
      {
        id: "t2",
        created: 2,
        type: "session.tool.called",
        data: { sessionID: "ses_1", assistantMessageID: "msg_1", id: "call_1", input: { q: "hi" }, executed: false },
      } as unknown as OpenCodeEvent,
      {
        id: "t3",
        created: 3,
        type: "session.step.streamed",
        data: { sessionID: "ses_1", assistantMessageID: "msg_1" },
      } as unknown as OpenCodeEvent,
    ]);

    const turn1Req = makeRequest({
      tools: { [longTool]: { description: "Long" } },
    });
    const turn1 = await h.collect(TEST_MODEL, turn1Req, storage);
    assert.deepEqual(
      turn1.parts.map((p) => p.type),
      ["tool-input-start", "tool-call", "finish"],
    );
    const toolCallPart = turn1.parts[1] as Extract<AI.ModelStreamPart, { type: "tool-call" }>;
    assert.equal(toolCallPart.toolName, longTool);
    assert.equal((turn1.parts[2] as Extract<AI.ModelStreamPart, { type: "finish" }>).finishReason, "tool-calls");
    // Session MUST stay parked, not archived or interrupted
    assert.equal(h.archivedIds.length, 0);
    assert.equal(h.interruptedIds.length, 0);

    // Turn 2: submit tool results and ignore trailing Step 1 events from msg_1
    h.setPendingCallIds(["call_1"]);
    h.setNextEvents([
      {
        id: "s1_end",
        created: 4,
        type: "session.step.ended",
        data: {
          sessionID: "ses_1",
          assistantMessageID: "msg_1",
          finish: "tool-calls",
          cost: 0,
          tokens: { input: 3, output: 20, reasoning: 0, cache: { read: 0, write: 5000 } },
        },
      } as OpenCodeEvent,
      {
        id: "s2_delta",
        created: 5,
        type: "session.text.delta",
        data: { sessionID: "ses_1", assistantMessageID: "msg_2", ordinal: 0, delta: "Done: OK" },
      } as OpenCodeEvent,
      {
        id: "s2_end",
        created: 6,
        type: "session.step.ended",
        data: {
          sessionID: "ses_1",
          assistantMessageID: "msg_2",
          finish: "stop",
          cost: 0,
          tokens: { input: 5, output: 15, reasoning: 0, cache: { read: 5000, write: 0 } },
        },
      } as OpenCodeEvent,
      {
        id: "s2_done",
        created: 7,
        type: "session.execution.succeeded",
        data: { sessionID: "ses_1" },
      } as OpenCodeEvent,
    ]);

    const turn2Req = makeRequest({
      messages: [
        ...turn1Req.messages!,
        {
          role: "assistant",
          content: [{ type: "tool-call", toolCallId: "call_1", toolName: longTool, input: { q: "hi" } }],
        },
        {
          role: "tool",
          content: [
            { type: "tool-result", toolCallId: "call_1", toolName: longTool, output: { type: "json", value: "OK" } },
          ],
        },
      ],
      tools: { [longTool]: { description: "Long" } },
    });

    const turn2 = await h.collect(TEST_MODEL, turn2Req, storage);
    assert.equal(h.submittedToolResults.length, 1);
    assert.deepEqual(
      turn2.parts.map((p) => p.type),
      ["text-delta", "finish"],
    );
    const turn2Finish = turn2.parts[1] as Extract<AI.ModelStreamPart, { type: "finish" }>;
    assert.equal(turn2Finish.totalUsage?.inputTokens, 5005);
    assert.deepEqual(h.archivedIds, ["ses_1"]);
  });

  it("falls back to import-and-resume-tools when parked calls disappeared and handles SessionNotFound on continuation", async () => {
    const h = makeFakeHarness();
    const storage = createMemoryStorage();

    // Seed stored state expecting call_99, but harness has pendingCallIds = [] (e.g. server restarted)
    const userMsg: AI.ModelMessage = { role: "user", content: [{ type: "text", text: "Hi" }] };
    const { hashMessage } = await import("../lib/history.ts");
    const rec: StoredSessionRecord = {
      opencodeSessionId: "ses_stale",
      modelKey: TEST_MODEL.id,
      systemHash: "h",
      messageHashes: [hashMessage(userMsg)],
      prefixHashes: [hashMessage(userMsg)],
      pendingToolCallIds: ["call_99"],
      lastAssistantMessageId: "msg_stale",
      lastUsedAt: Date.now(),
    };
    const { upsertStoredSession } = await import("../lib/storage.ts");
    await upsertStoredSession(storage, "rc_chat_1", rec);

    h.setNextEvents([
      {
        id: "r1",
        created: 1,
        type: "session.text.delta",
        data: { sessionID: "ses_imp_1", assistantMessageID: "msg_imp", ordinal: 0, delta: "Recovered!" },
      } as OpenCodeEvent,
      {
        id: "r2",
        created: 2,
        type: "session.execution.succeeded",
        data: { sessionID: "ses_imp_1" },
      } as OpenCodeEvent,
    ]);

    const res = await h.collect(
      TEST_MODEL,
      makeRequest({
        messages: [
          userMsg,
          { role: "assistant", content: [{ type: "tool-call", toolCallId: "call_99", toolName: "ping", input: {} }] },
          {
            role: "tool",
            content: [
              { type: "tool-result", toolCallId: "call_99", toolName: "ping", output: { type: "json", value: "pong" } },
            ],
          },
        ],
      }),
      storage,
    );

    assert.equal(h.importedCalls.length, 1);
    assert.equal(h.syntheticCalls.length, 1);
    assert.deepEqual(h.removedIds, ["ses_stale"]);
    assert.equal((res.parts[0] as { text?: string }).text, "Recovered!");

    // Now test SessionNotFound on user follow-up in same session -> falls back to import-and-prompt
    h.setSessionNotFoundOnNextPrompt(true);
    h.setNextEvents([
      {
        id: "r3",
        created: 3,
        type: "session.text.delta",
        data: { sessionID: "ses_imp_2", assistantMessageID: "msg_imp2", ordinal: 0, delta: "Rebuilt!" },
      } as OpenCodeEvent,
      {
        id: "r4",
        created: 4,
        type: "session.execution.succeeded",
        data: { sessionID: "ses_imp_2" },
      } as OpenCodeEvent,
    ]);

    const res2 = await h.collect(
      TEST_MODEL,
      makeRequest({
        messages: [
          userMsg,
          { role: "assistant", content: [{ type: "tool-call", toolCallId: "call_99", toolName: "ping", input: {} }] },
          {
            role: "tool",
            content: [
              { type: "tool-result", toolCallId: "call_99", toolName: "ping", output: { type: "json", value: "pong" } },
            ],
          },
          { role: "assistant", content: [{ type: "text", text: "Recovered!" }] },
          { role: "user", content: [{ type: "text", text: "Follow up" }] },
        ],
      }),
      storage,
    );
    assert.equal(h.importedCalls.length, 2);
    assert.equal((res2.parts[0] as { text?: string }).text, "Rebuilt!");
  });

  it("cancels pending calls and interrupts session if consumer aborts early, and surfaces bridge/execution errors", async () => {
    const h = makeFakeHarness();
    h.setNextEvents([
      {
        id: "a1",
        created: 1,
        type: "session.text.delta",
        data: { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, delta: "Partial" },
      } as OpenCodeEvent,
    ]);

    const gen = streamOpenCodeCompletion(TEST_MODEL, makeRequest(), h.makeDeps());
    const first = await gen.next();
    assert.equal(first.value?.type, "text-delta");
    await gen.return(undefined);
    assert.deepEqual(h.cancelledIds, ["ses_1"]);
    assert.deepEqual(h.interruptedIds, ["ses_1"]);

    // Bridge failure check
    h.setBridgeReady({ ready: false, reason: "Plugin timed out" });
    const errRes = await h.collect(TEST_MODEL, makeRequest());
    assert.equal(errRes.parts[0].type, "error");
    assert.match(String((errRes.parts[0] as { error: Error }).error.message), /Plugin timed out/);
  });
});
