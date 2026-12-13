import { Action, ActionPanel, Color, Icon, Keyboard, List, showInFinder } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import path from "path";
import { ContinueSessionForm } from "@/lib/components/ContinueForm";
import { CONTINUE_SHORTCUT } from "@/lib/components/RunActions";
import { editorName, openInEditor, resumeInTerminal } from "@/lib/handoff";
import { fileManagerName } from "@/lib/platform";
import { listSessions } from "@/lib/sessions";
import type { SessionInfo } from "@/lib/sessions";

const GOAL_COLOR: Record<string, Color> = {
  active: Color.Blue,
  complete: Color.Green,
  blocked: Color.Orange,
  budget_limited: Color.Yellow,
  error: Color.Red,
  paused: Color.SecondaryText,
};

function relative(date: Date): string {
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return date.toLocaleDateString();
}

export default function ResumeSession() {
  const { data: sessions = [], isLoading, revalidate } = usePromise(() => listSessions({ limit: 150 }), []);

  async function resume(session: SessionInfo) {
    try {
      await resumeInTerminal(session.file, session.cwd);
    } catch (error) {
      await showFailureToast(error, { title: "Could not open the terminal" });
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search sessions by title or project">
      <List.EmptyView
        icon={Icon.Terminal}
        title="No saved sessions"
        description="Unharnessed saves its sessions in ~/.unharnessed/sessions (or the Sessions Folder preference)."
      />
      {sessions.map((session) => {
        const project = session.cwd ? path.basename(session.cwd) : "Unknown folder";
        const accessories: List.Item.Accessory[] = [];
        if (session.running) {
          accessories.push({
            tag: { value: "Running", color: Color.Blue },
            tooltip: "Another Unharnessed process holds this session; resuming it is refused until that process ends.",
          });
        }
        if (session.goal?.status && session.goal.status !== "idle") {
          accessories.push({
            tag: {
              value: session.goal.status.replace("_", " "),
              color: GOAL_COLOR[session.goal.status] ?? Color.SecondaryText,
            },
            tooltip: session.goal.objective,
          });
        }
        accessories.push({ text: relative(session.updatedAt), tooltip: session.updatedAt.toLocaleString() });
        return (
          <List.Item
            key={session.file}
            icon={session.running ? { source: Icon.CircleProgress50, tintColor: Color.Blue } : Icon.Bubble}
            title={session.title}
            subtitle={project}
            keywords={[session.cwd, session.id]}
            accessories={accessories}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action title="Resume in Terminal" icon={Icon.Terminal} onAction={() => resume(session)} />
                  {!session.running && session.cwd && (
                    <Action.Push
                      title="Continue in Background"
                      icon={Icon.Play}
                      shortcut={CONTINUE_SHORTCUT}
                      target={<ContinueSessionForm session={session} onContinued={revalidate} />}
                    />
                  )}
                  {session.cwd && (
                    <Action
                      title={`Open Project in ${editorName()}`}
                      icon={Icon.Code}
                      shortcut={Keyboard.Shortcut.Common.Open}
                      onAction={() => openInEditor(session.cwd).catch((error) => showFailureToast(error))}
                    />
                  )}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.CopyToClipboard
                    title="Copy Session ID"
                    content={session.id}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  {session.cwd && <Action.CopyToClipboard title="Copy Project Path" content={session.cwd} />}
                  <Action
                    title={`Show Session File in ${fileManagerName}`}
                    icon={Icon.Finder}
                    onAction={() => showInFinder(session.file).catch((error) => showFailureToast(error))}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
