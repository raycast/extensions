// Managed by Raycast Agent Status
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const eventMap = {
  "session.created": "SessionStart",
  "session.execution.started": "UserPromptSubmit",
  "session.execution.succeeded": "Stop",
  "session.execution.failed": "StopFailure",
  "session.execution.interrupted": "Interrupt",
  "session.idle": "Stop",
  "session.error": "StopFailure",
  "session.deleted": "SessionEnd",
  "permission.asked": "PermissionRequest",
  "permission.updated": "PermissionRequest",
  "permission.replied": "PostToolUse",
  "question.asked": "PermissionRequest",
  "question.replied": "PostToolUse",
  "question.rejected": "Interrupt",
  "form.created": "PermissionRequest",
  "form.replied": "PostToolUse",
};

function operation(event) {
  if (event.type !== "session.status") return eventMap[event.type];
  const type = event.properties?.status?.type;
  if (type === "idle") return "Stop";
  if (type === "busy") return "SessionBusy";
  if (type === "retry") return "SessionRetry";
}

export const AgentStatus = async ({ directory, worktree }) => {
  const path = join(
    homedir(),
    "Library",
    "Application Support",
    "Agent Status",
    "record-event.mjs",
  );
  let recorder;
  try {
    recorder = (await import(pathToFileURL(path).href)).recordEvent;
  } catch {
    return {};
  }
  if (typeof recorder !== "function") return {};
  return {
    event: async ({ event }) => {
      const hook = operation(event);
      if (!hook) return;
      const data = event.properties ?? {};
      const id = data.sessionID ?? data.sessionId ?? data.info?.id;
      if (typeof id !== "string") return;
      recorder("opencode", hook, {
        session_id: id,
        cwd: data.info?.directory ?? directory ?? worktree,
        attention:
          event.type === "question.asked"
            ? "question"
            : event.type === "form.created"
              ? "input"
              : undefined,
      });
    },
  };
};
