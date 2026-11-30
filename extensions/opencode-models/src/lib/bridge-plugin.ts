export const BRIDGE_PLUGIN_VERSION = 1;
export const BRIDGE_PLUGIN_ID = "raycast-opencode-models-bridge";
export const BRIDGE_RPC_ID = "raycast-bridge";
export const BRIDGE_NAMESPACE = "rc";

export interface BridgeSystemPart {
  type: "text";
  text: string;
}

export interface BridgeToolSpec {
  wireName: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface PrepareTurnInput {
  sessionID: string;
  systemParts: BridgeSystemPart[];
  temperature?: number;
  toolChoice?: "auto" | "required";
  tools: BridgeToolSpec[];
}

export interface PrepareTurnOutput {
  ok: boolean;
  reloaded: boolean;
  toolCount: number;
}

export interface GetPendingCallsOutput {
  callIds: string[];
}

export interface BridgeToolResultItem {
  toolCallId: string;
  content?: Array<{ type: "text"; text: string }>;
  output?: unknown;
  isError?: boolean;
  errorText?: string;
}

export interface SubmitToolResultsInput {
  sessionID: string;
  results: BridgeToolResultItem[];
}

export interface SubmitToolResultsOutput {
  resolved: number;
  missing: string[];
}

export interface BridgePingOutput {
  ok: boolean;
  version: number;
  location: string;
}

/**
 * Minimal OpenCode config for the isolated Raycast workspace.
 */
export const BRIDGE_WORKSPACE_CONFIG =
  JSON.stringify(
    {
      $schema: "https://opencode.ai/config.json",
      snapshot: false,
      formatter: false,
      lsp: false,
    },
    null,
    2,
  ) + "\n";

/**
 * Zero-dependency OpenCode v2 plugin loaded only inside the isolated Raycast workspace.
 * Handles clean system prompt replacement, per-session tool filtering/renaming, and
 * live-parked client-executed Raycast tools via RPC.
 */
export const BRIDGE_PLUGIN_SOURCE = `const BRIDGE_VERSION = ${BRIDGE_PLUGIN_VERSION};
const NAMESPACE = ${JSON.stringify(BRIDGE_NAMESPACE)};
const DEFAULT_CALL_TIMEOUT_MS = 5 * 60 * 1000;

const ANY_OBJECT = {
  type: "object",
  additionalProperties: true,
};

const BRIDGE_RPC_DEF = {
  id: ${JSON.stringify(BRIDGE_RPC_ID)},
  methods: {
    ping: { input: ANY_OBJECT, output: ANY_OBJECT },
    prepareTurn: { input: ANY_OBJECT, output: ANY_OBJECT },
    getPendingCalls: { input: ANY_OBJECT, output: ANY_OBJECT },
    submitToolResults: { input: ANY_OBJECT, output: ANY_OBJECT },
    cancelPending: { input: ANY_OBJECT, output: ANY_OBJECT },
    cleanupSession: { input: ANY_OBJECT, output: ANY_OBJECT },
  },
  events: {},
};

function toolSignature(tool) {
  return JSON.stringify([tool.description ?? "", tool.inputSchema ?? {}]);
}

function toToolContent(result) {
  if (Array.isArray(result.content) && result.content.length > 0) {
    return result.content.map((item) => ({
      type: "text",
      text: typeof item?.text === "string" ? item.text : JSON.stringify(item ?? ""),
    }));
  }
  if (typeof result.output === "string") {
    return [{ type: "text", text: result.output || "(empty)" }];
  }
  if (result.output === undefined) {
    return [{ type: "text", text: "null" }];
  }
  return [{ type: "text", text: JSON.stringify(result.output) }];
}

export default {
  id: ${JSON.stringify(BRIDGE_PLUGIN_ID)},
  async setup(ctx) {
    const sessions = new Map();
    const registeredTools = new Map();
    const pendingCalls = new Map();
    let reloadPromise = Promise.resolve();

    function keyFor(sessionID, callID) {
      return \`\${sessionID}:\${callID}\`;
    }

    function clearPendingForSession(sessionID, reason) {
      for (const [key, entry] of pendingCalls.entries()) {
        if (entry.sessionID !== sessionID) continue;
        clearTimeout(entry.timer);
        pendingCalls.delete(key);
        entry.reject(new Error(reason));
      }
    }

    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: NAMESPACE,
        description: "Raycast AI Extension client-executed tools",
      });
      for (const tool of registeredTools.values()) {
        const effectiveId = \`\${NAMESPACE}_\${tool.wireName}\`;
        if (editor.get(effectiveId)) {
          editor.remove(effectiveId);
        }
        editor.add({
          name: tool.wireName,
          options: {
            namespace: NAMESPACE,
            codemode: false,
          },
          description: tool.description || "",
          input: tool.inputSchema,
          async execute(_input, toolCtx) {
            const key = keyFor(toolCtx.sessionID, toolCtx.id);
            return new Promise((resolve, reject) => {
              let settled = false;
              const cleanup = () => {
                clearTimeout(timer);
                pendingCalls.delete(key);
                if (toolCtx.signal) {
                  toolCtx.signal.removeEventListener("abort", onAbort);
                }
              };
              const finishResolve = (val) => {
                if (settled) return;
                settled = true;
                cleanup();
                resolve(val);
              };
              const finishReject = (err) => {
                if (settled) return;
                settled = true;
                cleanup();
                reject(err);
              };
              const onAbort = () => {
                finishReject(new Error("Tool execution aborted by OpenCode session"));
              };
              const timer = setTimeout(() => {
                finishReject(new Error("Timed out waiting for Raycast tool results"));
              }, DEFAULT_CALL_TIMEOUT_MS);

              if (toolCtx.signal?.aborted) {
                onAbort();
                return;
              }
              toolCtx.signal?.addEventListener("abort", onAbort, { once: true });

              pendingCalls.set(key, {
                sessionID: toolCtx.sessionID,
                callID: toolCtx.id,
                wireName: tool.wireName,
                resolve: finishResolve,
                reject: finishReject,
                timer,
              });
            });
          },
        });
      }
    });

    await ctx.session.hook("context", async (draft) => {
      const config = sessions.get(draft.sessionID);
      if (!config) return;

      if (Array.isArray(config.systemParts)) {
        draft.system = config.systemParts
          .filter((part) => typeof part?.text === "string" && part.text.length > 0)
          .map((part) => ({ type: "text", text: part.text }));
      }

      if (typeof config.temperature === "number") {
        draft.options.temperature = config.temperature;
      }

      const nextTools = {};
      const desired = Array.isArray(config.toolWireNames) ? [...config.toolWireNames].sort() : [];
      for (const wireName of desired) {
        const registeredName = \`\${NAMESPACE}_\${wireName}\`;
        const def = draft.tools[registeredName];
        if (def) {
          nextTools[wireName] = def;
        }
      }
      draft.tools = nextTools;
    });

    const rpc = await ctx.rpc.register(BRIDGE_RPC_DEF, {
      async ping() {
        return {
          ok: true,
          version: BRIDGE_VERSION,
          location: ctx.location.directory,
        };
      },
      async prepareTurn(input) {
        const { sessionID, systemParts, temperature, toolChoice, tools } = input;
        const incomingTools = Array.isArray(tools) ? tools : [];
        let changed = false;
        const wireNames = [];
        for (const t of incomingTools) {
          const wireName = String(t.wireName);
          wireNames.push(wireName);
          const normalized = {
            wireName,
            description: typeof t.description === "string" ? t.description : "",
            inputSchema:
              t.inputSchema && typeof t.inputSchema === "object"
                ? { type: "object", ...t.inputSchema }
                : { type: "object", properties: {} },
          };
          const sig = toolSignature(normalized);
          const existing = registeredTools.get(wireName);
          if (!existing || existing.sig !== sig) {
            registeredTools.set(wireName, { ...normalized, sig });
            changed = true;
          }
        }
        sessions.set(sessionID, {
          systemParts: Array.isArray(systemParts) ? systemParts : [],
          temperature: typeof temperature === "number" ? temperature : undefined,
          toolChoice,
          toolWireNames: wireNames,
        });
        if (changed) {
          reloadPromise = reloadPromise.then(() => ctx.tool.reload());
          await reloadPromise;
        }
        return { ok: true, reloaded: changed, toolCount: wireNames.length };
      },
      async getPendingCalls(input) {
        const { sessionID } = input;
        const callIds = [];
        for (const entry of pendingCalls.values()) {
          if (entry.sessionID === sessionID) {
            callIds.push(entry.callID);
          }
        }
        return { callIds };
      },
      async submitToolResults(input) {
        const { sessionID, results } = input;
        const items = Array.isArray(results) ? results : [];
        let resolved = 0;
        const missing = [];
        for (const item of items) {
          const key = keyFor(sessionID, item.toolCallId);
          const entry = pendingCalls.get(key);
          if (!entry) {
            missing.push(item.toolCallId);
            continue;
          }
          if (item.isError) {
            entry.reject(new Error(typeof item.errorText === "string" ? item.errorText : "Tool execution failed"));
          } else {
            entry.resolve({ content: toToolContent(item) });
          }
          resolved++;
        }
        return { resolved, missing };
      },
      async cancelPending(input) {
        const { sessionID, reason } = input;
        clearPendingForSession(sessionID, typeof reason === "string" ? reason : "Cancelled by Raycast");
        return { ok: true };
      },
      async cleanupSession(input) {
        const { sessionID } = input;
        sessions.delete(sessionID);
        clearPendingForSession(sessionID, "Session cleaned up");
        return { ok: true };
      },
    });

    return async () => {
      for (const entry of pendingCalls.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error("Bridge plugin unloaded"));
      }
      pendingCalls.clear();
      sessions.clear();
      await rpc.dispose();
    };
  },
};
`;
