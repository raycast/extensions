import {
  Action,
  ActionPanel,
  confirmAlert,
  Icon,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { runCollector } from "./collector";
import { canClearSession } from "./dismissals";
import { harnesses, type Provider } from "./harnesses";
import {
  originatingTerminal,
  resumeCommand,
  sessionSearchTitle,
  sessionTarget,
} from "./session-navigation";
import { pullRequests } from "./session-detail";
import type { Session } from "./status";

export function SessionActions({
  item,
  refresh,
  clearSession,
  clearReadSessions,
  togglePreview,
  showingPreview,
  markRead,
  openSession,
}: {
  item: Session;
  refresh: () => Promise<void>;
  togglePreview?: () => void;
  showingPreview?: boolean;
  clearReadSessions: () => Promise<void>;
  clearSession: (item: Session) => Promise<boolean>;
  markRead?: (item: Session) => Promise<void>;
  openSession: (item: Session, preferOrigin?: boolean) => Promise<void>;
}) {
  const target = sessionTarget(item);
  const origin = originatingTerminal(item);
  const label = harnesses[item.provider].label;
  const linkedTitle = `Open Linked Session in ${label}`;
  const searchTitle = sessionSearchTitle(item);
  const resume = resumeCommand(item);
  const terminalTitles = {
    iterm: "Reveal Session in iTerm",
    terminal: "Reveal Session in Terminal",
    cursor: "Bring Cursor Forward",
    vscode: "Bring VS Code Forward",
  };
  return (
    <ActionPanel>
      {item.originUrl ? (
        <Action
          title={`Open Session in ${item.origin === "linear-code" ? "Linear" : "Linear Workbench"}`}
          icon={Icon.AppWindow}
          onAction={() => openSession(item)}
        />
      ) : target && !origin ? (
        <Action.Open
          title={linkedTitle}
          target={target}
          onOpen={() => void markRead?.(item)}
          icon={Icon.AppWindow}
        />
      ) : (
        <Action
          title={origin ? terminalTitles[origin] : `Open Session in ${label}`}
          icon={Icon.AppWindow}
          onAction={() => openSession(item)}
        />
      )}
      <Action
        title={showingPreview ? "Hide Preview" : "Show Preview"}
        icon={Icon.Eye}
        shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
        onAction={
          togglePreview ??
          (() =>
            launchCommand({
              name: "sessions",
              type: LaunchType.UserInitiated,
              context: { previewId: item.id },
            }))
        }
      />
      {markRead && (
        <Action
          title="Mark as Read"
          icon={Icon.CheckCircle}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={() => markRead(item)}
        />
      )}
      {!!item.workers?.length && (
        <ActionPanel.Submenu title="Open Worker…" icon={Icon.Person}>
          {item.workers.map((worker) => (
            <Action
              key={worker.id}
              title={worker.title}
              icon={Icon.AppWindow}
              onAction={() => openSession(worker)}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      {pullRequests(item).map(({ url, label }) => (
        <Action.OpenInBrowser key={url} url={url} title={`Open ${label}`} />
      ))}
      {(item.originUrl ? sessionTarget(item, false) : origin) && (
        <Action
          title={linkedTitle}
          icon={Icon.AppWindow}
          onAction={() => openSession(item, false)}
        />
      )}
      {target && (
        <Action.CopyToClipboard title="Copy Session Link" content={target} />
      )}
      {searchTitle && (
        <Action.CopyToClipboard
          title={
            item.parentTitle
              ? "Copy Parent Conversation Title"
              : "Copy Session Title"
          }
          content={searchTitle}
        />
      )}
      {resume && (
        <Action.CopyToClipboard
          title="Copy Resume Command"
          content={resume}
          shortcut={{ modifiers: ["cmd"], key: "c" }}
        />
      )}
      {item.cwd && (
        <Action.Open
          title="Open Project Folder"
          icon={Icon.Folder}
          target={item.cwd}
          shortcut={Keyboard.Shortcut.Common.OpenWith}
        />
      )}
      <Action.CopyToClipboard
        title="Copy Session ID"
        content={item.sessionId}
      />
      {item.summary && (
        <Action.CopyToClipboard
          title="Copy Work Summary"
          content={item.summary}
        />
      )}
      {canClearSession(item) && (
        <Action
          title="Clear Session"
          icon={Icon.Eraser}
          shortcut={{ modifiers: ["cmd", "shift"], key: "backspace" }}
          onAction={async () => {
            try {
              if (!(await clearSession(item))) {
                await showToast({
                  style: Toast.Style.Failure,
                  title: "Session is no longer Ready or Idle",
                });
              }
            } catch {
              await showToast({
                style: Toast.Style.Failure,
                title: "Could not clear session",
              });
            }
          }}
        />
      )}
      <ClearReadAction clearReadSessions={clearReadSessions} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
    </ActionPanel>
  );
}

export function ClearReadAction({
  clearReadSessions,
}: {
  clearReadSessions: () => Promise<void>;
}) {
  return (
    <Action
      title="Clear All Read Sessions"
      icon={Icon.Eraser}
      shortcut={{ modifiers: ["cmd", "opt"], key: "backspace" }}
      onAction={clearReadSessions}
    />
  );
}

export function OpenSessionsAction() {
  return (
    <Action
      title="Show All Agent Sessions"
      icon={Icon.List}
      onAction={() =>
        launchCommand({ name: "sessions", type: LaunchType.UserInitiated })
      }
    />
  );
}

export function ConfigureHarnessAction({ provider }: { provider: Provider }) {
  return (
    <Action
      title={`Configure ${harnesses[provider].label}`}
      icon={Icon.Gear}
      onAction={openExtensionPreferences}
    />
  );
}

type HooksProps = { refresh: () => Promise<void> };

export function InstallHooksAction(props: HooksProps) {
  return <HooksAction {...props} install />;
}

export function RemoveHooksAction(props: HooksProps) {
  return <HooksAction {...props} install={false} />;
}

function HooksAction({ refresh, install }: HooksProps & { install: boolean }) {
  const title = install ? "Install Attention Hooks" : "Remove Attention Hooks";
  return (
    <Action
      title={title}
      icon={Icon.Plug}
      onAction={async () => {
        const confirmed = await confirmAlert({
          title: title + "?",
          message: install
            ? "This updates Codex, Claude Code, and Antigravity settings. A local Python script records activity and short request and reply excerpts in ~/.local/share/agent-sessions. Existing settings are backed up there."
            : "Remove this extension’s hooks from Codex, Claude Code, and Antigravity. Local history and backups will remain in ~/.local/share/agent-sessions.",
          primaryAction: { title: install ? "Install Hooks" : "Remove Hooks" },
        });
        if (!confirmed) return;
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: install ? "Installing hooks" : "Removing hooks",
        });
        try {
          await runCollector(install ? "install" : "uninstall");
          toast.style = Toast.Style.Success;
          toast.title = install ? "Hooks installed" : "Hooks removed";
          toast.message = install
            ? "Restart agents. Review new Codex hooks in /hooks."
            : "Restart agents to finish removing hooks.";
          await refresh();
        } catch (failure) {
          toast.style = Toast.Style.Failure;
          toast.title = install
            ? "Could not install hooks"
            : "Could not remove hooks";
          toast.message =
            failure instanceof Error ? failure.message : String(failure);
        }
      }}
    />
  );
}
