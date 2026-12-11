import {
  Action,
  Icon,
  LaunchType,
  launchCommand,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { isSavedCodexThread } from "./codex-threads";
import { claudeDesktopSessions, uuid } from "./session-catalog";
import type { Session } from "./status";

const iterm = /^w\d+t\d+p\d+:[0-9a-f-]{36}$/i;
const openCodeId = /^(?:ses|session)_[a-z0-9_-]{1,120}$/i;

function resumeCommand(session: Session, id?: string) {
  if (
    session.surface === "opencode" &&
    session.sessionRef &&
    openCodeId.test(session.sessionRef)
  )
    return `opencode --session ${session.sessionRef}`;
  if (!id) return;
  switch (session.surface) {
    case "claude-cli":
      return `claude --resume ${id}`;
    case "antigravity-cli":
      return `agy --conversation ${id}`;
    case "codex-cli":
      return `codex resume ${id}`;
    case "grok-cli":
      return `grok --resume ${id}`;
  }
}

async function claudeSessionLink(id: string) {
  for await (const entry of claudeDesktopSessions()) {
    if (entry.id === id) return entry.link;
  }
}

export function OpenAgentSessions() {
  return (
    <Action
      title="Open Agent Sessions"
      icon={Icon.List}
      onAction={() =>
        launchCommand({
          name: "agent-sessions",
          type: LaunchType.UserInitiated,
        })
      }
    />
  );
}

export function SessionActions({ session }: { session: Session }) {
  const id =
    session.sessionRef && uuid.test(session.sessionRef)
      ? session.sessionRef
      : undefined;
  const terminal =
    session.terminalRef && iterm.test(session.terminalRef)
      ? session.terminalRef
      : undefined;
  const codex = !session.parentId && session.surface.startsWith("codex-") && id;
  const resume = resumeCommand(session, id);

  return (
    <>
      {terminal && (
        <Action
          title="Show iTerm2 Session"
          icon={Icon.Terminal}
          onAction={() =>
            open(`iterm2:reveal?sessionid=${encodeURIComponent(terminal)}`)
          }
        />
      )}
      {session.surface === "claude-desktop" && (
        <Action
          title="Open Claude Code Session"
          icon={Icon.ArrowRight}
          onAction={async () => {
            const link = await claudeSessionLink(
              session.parentId ?? session.id,
            );
            if (link) {
              await open(link);
            } else {
              await open("/Applications/Claude.app");
              await showToast({
                style: Toast.Style.Failure,
                title: "Opened Claude",
                message: "This session has no matching local link.",
              });
            }
          }}
        />
      )}
      {codex && (
        <Action
          title="Open Codex Thread"
          icon={Icon.ArrowRight}
          onAction={async () => {
            if ((await isSavedCodexThread(id)) === false) {
              await showToast({
                style: Toast.Style.Failure,
                title: "No saved Codex thread",
                message:
                  "Codex reported this session’s status, but the local chat is unavailable.",
              });
              return;
            }
            await open(`codex://threads/${id}`);
          }}
        />
      )}
      {session.surface === "antigravity-app" && (
        <Action
          title="Open Antigravity App"
          icon={Icon.ArrowRight}
          onAction={() => open("/Applications/Antigravity.app")}
        />
      )}
      {session.surface === "antigravity-ide" && (
        <Action
          title="Open Antigravity IDE"
          icon={Icon.ArrowRight}
          onAction={() => open("/Applications/Antigravity IDE.app")}
        />
      )}
      {resume && (
        <Action.CopyToClipboard title="Copy Resume Command" content={resume} />
      )}
    </>
  );
}
