import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const iterm = /^w\d+t\d+p\d+:[0-9a-f-]{36}$/i;
const stateDir =
  process.env.AGENT_STATUS_STATE_DIR ??
  join(homedir(), "Library", "Application Support", "Agent Status", "sessions");

function processOwner(provider) {
  const processes = new Map();
  const listing = execFileSync("/bin/ps", ["-axo", "pid=,ppid=,comm="], {
    encoding: "utf8",
    timeout: 1000,
    maxBuffer: 4 * 1024 * 1024,
  });
  for (const line of listing.split("\n")) {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/);
    if (match)
      processes.set(Number(match[1]), {
        parent: Number(match[2]),
        command: match[3],
      });
  }
  let pid = process.ppid;
  let cli;
  for (let depth = 0; depth < 24 && processes.has(pid); depth++) {
    const { parent, command } = processes.get(pid);
    if (
      provider === "codex" &&
      /\/(?:ChatGPT|Codex|CodexCLI)\.app\//i.test(command)
    ) {
      return { surface: "codex-desktop", pid, command };
    }
    if (
      provider === "claude" &&
      /\/(?:Claude|Claude Science)\.app\//i.test(command)
    ) {
      return { surface: "claude-desktop", pid, command };
    }
    const executable = basename(command);
    if (provider === "codex" && /^codex(?:-[\w-]+)?$/.test(executable)) {
      return { surface: "codex-cli", pid, command };
    }
    if (
      !cli &&
      provider === "claude" &&
      /^claude(?:-[\w-]+)?$/.test(executable)
    ) {
      cli = { surface: "claude-cli", pid, command };
    }
    pid = parent;
  }
  return cli;
}

function source(provider, payload) {
  if (provider === "grok") return { surface: "grok-cli" };
  if (provider === "cursor") return { surface: "cursor-agents" };
  if (provider === "gemini") return { surface: "gemini-cli" };
  if (provider === "opencode") return { surface: "opencode" };
  if (provider === "qoder") return { surface: "qoder" };
  if (provider === "trae") return { surface: "trae" };
  if (provider === "antigravity") {
    const path = [payload.transcriptPath, payload.artifactDirectoryPath].join(
      " ",
    );
    if (path.includes("/antigravity-cli/"))
      return { surface: "antigravity-cli" };
    if (path.includes("/antigravity-ide/"))
      return { surface: "antigravity-ide" };
    if (path.includes("/antigravity/")) return { surface: "antigravity-app" };
    return { surface: "antigravity-unknown" };
  }
  if (
    provider === "claude" &&
    /^(?:cli|sdk-cli)$/.test(process.env.CLAUDE_CODE_ENTRYPOINT ?? "")
  ) {
    return processOwner(provider) ?? { surface: "claude-cli" };
  }
  return processOwner(provider) ?? { surface: provider + "-unknown" };
}

function attentionFor(event, payload) {
  const tool = payload.tool_name ?? payload.toolName;
  const question = tool === "AskUserQuestion" || tool === "request_user_input";
  if (event === "PreToolUse" && question) return "question";
  if (event === "PermissionRequest") {
    if (question || payload.attention === "question") return "question";
    return payload.attention === "input" ? "input" : "approval";
  }
  if (event !== "Notification") return;
  switch (payload.notification_type ?? payload.notificationType) {
    case "permission_prompt":
    case "ToolPermission":
      return question ? "question" : "approval";
    case "ask_user_question":
      return "question";
    case "document_review":
      return "review";
    case "elicitation_dialog":
    case "elicitation_url_dialog":
    case "agent_needs_input":
    case "browser_interaction":
      return "input";
  }
}

function stateFor(provider, event, payload) {
  switch (event) {
    case "SessionStart":
      return payload.source === "compact" ? null : "idle";
    case "UserPromptSubmit":
    case "SessionBusy":
    case "PreToolUse":
    case "PostToolUse":
    case "PostToolUseFailure":
    case "PermissionDenied":
    case "PreInvocation":
    case "SubagentStart":
      return "working";
    case "Notification":
      if (
        ["elicitation_complete", "elicitation_response"].includes(
          payload.notification_type,
        )
      )
        return "working";
      if (payload.notification_type === "idle_prompt" && provider === "trae")
        return "done";
      return null;
    case "Stop":
      if (
        payload.terminationReason === "USER_CANCELED" ||
        payload.status === "aborted"
      )
        return "interrupted";
      if (
        payload.terminationReason === "ERROR" ||
        payload.status === "error" ||
        payload.error
      )
        return "error";
      return payload.fullyIdle === false ? "working" : "done";
    case "SubagentStop":
      return "done";
    case "StopFailure":
      return "error";
    case "SessionRetry":
      return "retrying";
    case "Interrupt":
      return "interrupted";
    case "SessionEnd":
      return "closed";
    default:
      return null;
  }
}

const eventNames = {
  sessionStart: "SessionStart",
  beforeSubmitPrompt: "UserPromptSubmit",
  postToolUse: "PostToolUse",
  stop: "Stop",
  sessionEnd: "SessionEnd",
  BeforeAgent: "UserPromptSubmit",
  AfterAgent: "Stop",
  BeforeTool: "PreToolUse",
  AfterTool: "PostToolUse",
};
const openCodeId = /^(?:ses|session)_[a-z0-9_-]{1,120}$/i;

export function recordEvent(provider, name, payload) {
  const observedAt = Date.now();
  const event = eventNames[name] ?? name;
  try {
    // Grok can import another tool's global hooks. Use the native Grok
    // configuration to record those events once under the right source.
    if (provider !== "grok" && process.env.GROK_HOOK_EVENT) return;
    if (provider === "claude" && payload.cursor_version) return;
    const session =
      payload.session_id ??
      payload.sessionId ??
      payload.conversationId ??
      payload.conversation_id;
    const subagent = event.startsWith("Subagent")
      ? payload.agent_id
      : undefined;
    const attention = attentionFor(event, payload);
    // Claude confirms visible permission prompts through Notification. The
    // earlier hook can also run when a host or another hook decides the request.
    if (
      provider === "claude" &&
      event === "PermissionRequest" &&
      attention === "approval"
    )
      return;
    const state = attention ? "waiting" : stateFor(provider, event, payload);
    if (
      state &&
      typeof session === "string" &&
      session &&
      (!event.startsWith("Subagent") || subagent)
    ) {
      const owner = source(provider, payload);
      const sessionKey = createHash("sha256")
        .update(JSON.stringify([provider, session]))
        .digest("hex");
      const id = subagent
        ? createHash("sha256")
            .update(JSON.stringify([sessionKey, subagent]))
            .digest("hex")
        : sessionKey;
      const parentSession =
        payload.parent_conversation_id ??
        payload.parentConversationId ??
        payload.parent_session_id ??
        payload.parentSessionId;
      const parentId =
        typeof parentSession === "string" &&
        parentSession &&
        parentSession !== session
          ? createHash("sha256")
              .update(JSON.stringify([provider, parentSession]))
              .digest("hex")
          : subagent
            ? sessionKey
            : undefined;
      const cwd =
        payload.cwd ||
        payload.workspaceRoot ||
        payload.workspacePaths?.[0] ||
        payload.workspace_roots?.[0] ||
        (provider === "trae" && event === "SessionStart" ? process.cwd() : "");
      const project =
        typeof cwd === "string"
          ? basename(cwd)
              .replace(/[\x00-\x1f\x7f]/g, "")
              .slice(0, 120)
          : "";
      const kind =
        typeof payload.agent_type === "string"
          ? payload.agent_type.replace(/[^\w .:-]/g, "").slice(0, 36)
          : "";
      const title =
        provider === "claude" &&
        !subagent &&
        typeof payload.session_title === "string"
          ? payload.session_title.replace(/[\x00-\x1f\x7f]/g, " ").trim()
          : "";
      mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      const filename = join(stateDir, id + ".json");
      let prior;
      try {
        prior = JSON.parse(readFileSync(filename, "utf8"));
      } catch {
        /* First event for this session. */
      }
      if (prior?.state === "waiting" && event === "SessionBusy") return;
      if (!prior || prior.updatedAt <= observedAt) {
        const lastUsedAt =
          event === "SessionStart" ||
          event === "UserPromptSubmit" ||
          (provider === "antigravity" &&
            event === "PreInvocation" &&
            payload.invocationNum === 0)
            ? observedAt
            : prior?.lastUsedAt;
        const surface = owner.surface.endsWith("-unknown")
          ? (prior?.surface ?? owner.surface)
          : owner.surface;
        const terminal = process.env.ITERM_SESSION_ID ?? "";
        const workdir = [
          "claude-cli",
          "codex-cli",
          "antigravity-cli",
          "grok-cli",
          "opencode",
        ].includes(surface)
          ? typeof cwd === "string" &&
            isAbsolute(cwd) &&
            !/[\x00-\x1f\x7f]/.test(cwd)
            ? cwd
            : prior?.workdir
          : undefined;
        const record = {
          id,
          surface,
          ...(!subagent &&
          (((provider === "codex" || surface.endsWith("-cli")) &&
            uuid.test(session)) ||
            (provider === "opencode" && openCodeId.test(session)))
            ? { sessionRef: session }
            : {}),
          ...((surface.endsWith("-cli") || provider === "opencode") &&
          iterm.test(terminal)
            ? { terminalRef: terminal }
            : {}),
          state:
            event === "SessionEnd" &&
            ["done", "error", "interrupted"].includes(prior?.state)
              ? prior.state
              : state,
          ...(attention
            ? {
                attention:
                  prior?.state === "waiting" &&
                  prior.attention === "question" &&
                  event === "Notification" &&
                  attention === "approval"
                    ? "question"
                    : attention,
              }
            : {}),
          ...(event === "PermissionRequest" &&
          attention === "approval" &&
          (provider === "codex" || provider === "qoder")
            ? { approvalPending: true }
            : {}),
          updatedAt: observedAt,
          ...(Number.isFinite(lastUsedAt) ? { lastUsedAt } : {}),
          project: project || prior?.project || "",
          ...(workdir ? { workdir } : {}),
          ...(title || prior?.title ? { title: title || prior.title } : {}),
          ...(parentId || prior?.parentId
            ? { parentId: parentId || prior.parentId }
            : {}),
          ...(subagent ? { kind: kind || "Subagent" } : {}),
        };
        const temporary = join(stateDir, "." + randomUUID());
        try {
          writeFileSync(temporary, JSON.stringify(record), {
            mode: 0o600,
            flag: "wx",
          });
          renameSync(temporary, filename);
        } finally {
          rmSync(temporary, { force: true });
        }
      }
    }
  } catch (error) {
    process.stderr.write(
      "Agent Status could not record a hook event: " +
        (error?.code ?? error?.name ?? "unknown") +
        "\n",
    );
  }
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const [provider, name] = process.argv.slice(2);
  try {
    recordEvent(provider, name, JSON.parse(readFileSync(0, "utf8")));
  } catch {
    process.stderr.write("Agent Status could not read a hook event.\n");
  }
  if (provider === "antigravity" && name === "PreToolUse") {
    // Pass through to the next hook or Antigravity's normal permission policy.
    process.stdout.write('{"decision":"allow"}\n');
  } else if (provider === "cursor" && name === "beforeSubmitPrompt") {
    process.stdout.write('{"continue":true}\n');
  } else {
    process.stdout.write("{}\n");
  }
}
