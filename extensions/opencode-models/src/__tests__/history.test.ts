import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AI } from "@raycast/api";
import type { OpenCodeClient, SessionInfo } from "@opencode/client";
import {
  buildImportPayload,
  cleanupExpiredSessions,
  extractSystemParts,
  hashAssistantSummary,
  hashMessage,
  planTurnExecution,
  RAYCAST_SESSION_SOURCE,
  SESSION_MAX_AGE_MS,
} from "../lib/history.ts";
import { createMemoryStorage, upsertStoredSession } from "../lib/storage.ts";

describe("history synchronisation, session import, and cleanup", () => {
  it("extracts request.system, role=system messages, and toolChoice=required directive", () => {
    const { systemParts, conversationMessages } = extractSystemParts(
      "Primary system.",
      [
        { role: "system", content: "Extra system." },
        { role: "user", content: [{ type: "text", text: "Hello" }] },
      ],
      "required",
      true,
    );

    assert.equal(systemParts.length, 3);
    assert.equal(systemParts[0].text, "Primary system.");
    assert.equal(systemParts[1].text, "Extra system.");
    assert.match(systemParts[2].text, /must call at least one/i);
    assert.equal(conversationMessages.length, 1);
    assert.equal(conversationMessages[0].role, "user");
  });

  it("hashes assistant messages consistently with or without reasoning blocks", () => {
    const withReasoning: AI.ModelMessage = {
      role: "assistant",
      content: [
        { type: "reasoning", text: "internal chain of thought" },
        { type: "text", text: "Answer 42" },
        { type: "tool-call", toolCallId: "call_1", toolName: "calc", input: { a: 1 } },
      ],
    };
    const withoutReasoning: AI.ModelMessage = {
      role: "assistant",
      content: [
        { type: "text", text: "Answer 42" },
        { type: "tool-call", toolCallId: "call_1", toolName: "calc", input: { a: 1 } },
      ],
    };
    assert.equal(hashMessage(withReasoning), hashMessage(withoutReasoning));
    assert.equal(
      hashMessage(withReasoning),
      hashAssistantSummary("Answer 42", [{ id: "call_1", toolName: "calc", input: { a: 1 } }]),
    );
  });

  it("plans new-session, continue-session, resume-tools, and divergent import paths", () => {
    const user1: AI.ModelMessage = { role: "user", content: [{ type: "text", text: "Hi" }] };
    const assistantCall: AI.ModelMessage = {
      role: "assistant",
      content: [{ type: "tool-call", toolCallId: "call_1", toolName: "add", input: { a: 1, b: 2 } }],
    };
    const toolRes: AI.ModelMessage = {
      role: "tool",
      content: [{ type: "tool-result", toolCallId: "call_1", toolName: "add", output: { type: "json", value: 3 } }],
    };
    const assistantFinal: AI.ModelMessage = {
      role: "assistant",
      content: [{ type: "text", text: "It is 3." }],
    };
    const user2: AI.ModelMessage = { role: "user", content: [{ type: "text", text: "Double it" }] };

    assert.equal(planTurnExecution([user1]).mode, "new-session");

    const parkedPlan = planTurnExecution([user1, assistantCall, toolRes], {
      opencodeSessionId: "ses_1",
      modelKey: "p/m",
      systemHash: "s",
      messageHashes: [hashMessage(user1)],
      prefixHashes: [hashMessage(user1)],
      pendingToolCallIds: ["call_1"],
      lastAssistantMessageId: "msg_a1",
      lastUsedAt: 1,
    });
    assert.equal(parkedPlan.mode, "resume-tools");
    if (parkedPlan.mode === "resume-tools") {
      assert.equal(parkedPlan.toolResults[0].toolCallId, "call_1");
      assert.deepEqual(parkedPlan.toolResults[0].content, [{ type: "text", text: "3" }]);
    }

    const continuePlan = planTurnExecution([user1, assistantCall, toolRes, assistantFinal, user2], {
      opencodeSessionId: "ses_1",
      modelKey: "p/m",
      systemHash: "s",
      messageHashes: [
        hashMessage(user1),
        hashMessage(assistantCall),
        hashMessage(toolRes),
        hashMessage(assistantFinal),
      ],
      pendingToolCallIds: [],
      lastAssistantMessageId: "msg_a2",
      lastUsedAt: 2,
    });
    assert.equal(continuePlan.mode, "continue-session");

    // Edited earlier message -> divergence import
    const editedUser1: AI.ModelMessage = { role: "user", content: [{ type: "text", text: "Edited Hi" }] };
    const divergedPlan = planTurnExecution([editedUser1, assistantFinal, user2], {
      opencodeSessionId: "ses_1",
      modelKey: "p/m",
      systemHash: "s",
      messageHashes: [hashMessage(user1), hashMessage(assistantFinal)],
      pendingToolCallIds: [],
      lastUsedAt: 2,
    });
    assert.equal(divergedPlan.mode, "import-and-prompt");
    if (divergedPlan.mode === "import-and-prompt") {
      assert.equal(divergedPlan.staleSessionId, "ses_1");
      assert.equal(divergedPlan.priorMessages.length, 2);
    }

    // Tool result without parked session -> import-and-resume-tools
    const recoverToolPlan = planTurnExecution([user1, assistantCall, toolRes]);
    assert.equal(recoverToolPlan.mode, "import-and-resume-tools");
  });

  it("builds valid experimental.session.import payloads merging assistant tool calls and tool outputs", async () => {
    const payload = await buildImportPayload({
      projectID: "proj_1",
      workspaceDir: "/tmp/ws",
      modelRef: { providerID: "github-copilot", id: "claude-haiku-4.5" },
      title: "Raycast AI Chat",
      raycastSessionId: "rc_1",
      toWireToolName: new Map([["very_long_raycast_tool_name", "very_long_abcd1234"]]),
      messages: [
        { role: "user", content: [{ type: "text", text: "Run tool" }] },
        {
          role: "assistant",
          content: [
            {
              type: "tool-call",
              toolCallId: "call_1",
              toolName: "very_long_raycast_tool_name",
              input: { x: 1 },
            },
          ],
        },
        {
          role: "tool",
          content: [
            {
              type: "tool-result",
              toolCallId: "call_1",
              toolName: "very_long_raycast_tool_name",
              output: { type: "json", value: { result: 99 } },
            },
          ],
        },
      ],
      now: 1_700_000_000_000,
    });

    assert.match(payload.info.id, /^ses_/);
    assert.equal(payload.messages.length, 2);
    const assistant = payload.messages[1] as Record<string, unknown>;
    assert.equal(assistant.type, "assistant");
    const content = assistant.content as Array<Record<string, unknown>>;
    assert.equal(content[0].name, "very_long_abcd1234");
    assert.equal((content[0].state as Record<string, unknown>).status, "completed");
  });

  it("cleans up expired (>24h) Raycast sessions while ignoring non-Raycast sessions", async () => {
    const storage = createMemoryStorage();
    const now = 1_800_000_000_000;
    const oldTime = now - SESSION_MAX_AGE_MS - 10_000;

    await upsertStoredSession(storage, "rc_old", {
      opencodeSessionId: "ses_old",
      modelKey: "p/m",
      systemHash: "h",
      messageHashes: [],
      pendingToolCallIds: [],
      lastUsedAt: oldTime,
    });
    await upsertStoredSession(storage, "rc_fresh", {
      opencodeSessionId: "ses_fresh",
      modelKey: "p/m",
      systemHash: "h",
      messageHashes: [],
      pendingToolCallIds: [],
      lastUsedAt: now - 1000,
    });

    const removedIds: string[] = [];
    const fakeSessions: SessionInfo[] = [
      {
        id: "ses_old",
        projectID: "p",
        agent: "build",
        model: { providerID: "p", id: "m" },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        time: { created: oldTime, updated: oldTime },
        metadata: { source: RAYCAST_SESSION_SOURCE },
        location: { directory: "/tmp/ws" },
      },
      {
        id: "ses_fresh",
        projectID: "p",
        agent: "build",
        model: { providerID: "p", id: "m" },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        time: { created: now - 1000, updated: now - 1000 },
        metadata: { source: RAYCAST_SESSION_SOURCE },
        location: { directory: "/tmp/ws" },
      },
      {
        id: "ses_foreign",
        projectID: "p",
        agent: "build",
        model: { providerID: "p", id: "m" },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        time: { created: oldTime, updated: oldTime },
        metadata: { source: "other-app" },
        location: { directory: "/tmp/ws" },
      },
    ];

    const fakeClient = {
      session: {
        list: async ({ archived }: { archived?: boolean }) => ({
          data: archived ? fakeSessions : [],
          cursor: {},
        }),
        remove: async ({ sessionID }: { sessionID: string }) => {
          removedIds.push(sessionID);
        },
      },
    } as unknown as OpenCodeClient;

    const removed = await cleanupExpiredSessions(fakeClient, storage, "/tmp/ws", now);
    assert.equal(removed, 1);
    assert.deepEqual(removedIds, ["ses_old"]);
  });
});
