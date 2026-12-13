import {
  Action,
  ActionPanel,
  Alert,
  Icon,
  Keyboard,
  confirmAlert,
  open,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { ReactNode } from "react";
import { ContinueRunForm } from "@/lib/components/ContinueForm";
import { ALERT_TEXT_MAX, oneLine } from "@/lib/format";
import { editorName, openInEditor, openTranscript, resumeInTerminal } from "@/lib/handoff";
import { fileManagerName } from "@/lib/platform";
import { canContinue } from "@/lib/runs/continue";
import { deleteRun, killRun, runFiles } from "@/lib/runs/store";
import type { RunView } from "@/lib/runs/types";
import { sessionFileFor } from "@/lib/sessions";

interface Props {
  run: RunView;
  onChange: () => void;
  /** Shown first, for example "Show Details" in the list. */
  primary?: ReactNode;
  /** Replaces the transcript export, such as in a widget, where an action must finish within 30 seconds. */
  transcriptAction?: ReactNode;
  /** Replaces the Continue form, such as in a widget, which can't push a view. */
  continueAction?: ReactNode;
}

/** Exports a run's session to HTML and opens it, with a toast while it works. */
export async function showTranscript(run: RunView): Promise<void> {
  const sessionId = run.state?.sessionId;
  if (!sessionId) return;
  const toast = await showToast({ style: Toast.Style.Animated, title: "Exporting the transcript…" });
  try {
    await openTranscript(await sessionFileFor(sessionId), runFiles.transcript(run.dir));
    await toast.hide();
  } catch (error) {
    await showFailureToast(error, { title: "Could not export the transcript" });
  }
}

export const TRANSCRIPT_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "t" },
  Windows: { modifiers: ["ctrl"], key: "t" },
};

export const CONTINUE_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "enter" },
  Windows: { modifiers: ["ctrl", "shift"], key: "enter" },
};

export function RunActions({ run, onChange, primary, transcriptAction, continueAction }: Props) {
  const sessionId = run.state?.sessionId;

  async function resume() {
    if (!sessionId) return;
    try {
      await resumeInTerminal(await sessionFileFor(sessionId), run.state?.sessionCwd ?? run.meta.cwd);
    } catch (error) {
      await showFailureToast(error, { title: "Could not open the terminal" });
    }
  }

  async function stop() {
    const confirmed = await confirmAlert({
      title: "Stop this run?",
      message: `${oneLine(run.meta.objective, ALERT_TEXT_MAX)}\n\nThe agent and every command it started are stopped.`,
      primaryAction: { title: "Stop Run", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await killRun(run);
      await showToast({ style: Toast.Style.Success, title: "Run stopped" });
      onChange();
    } catch (error) {
      await showFailureToast(error, { title: "Could not stop the run" });
    }
  }

  async function remove() {
    const confirmed = await confirmAlert({
      title: "Delete this run's record?",
      message: "Its log and state are removed from Raycast. The Unharnessed session itself is kept.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await deleteRun(run);
      onChange();
    } catch (error) {
      await showFailureToast(error, { title: "Could not delete the run" });
    }
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primary}
        {canContinue(run) &&
          (continueAction ?? (
            <Action.Push
              title="Continue Run"
              icon={Icon.Play}
              shortcut={CONTINUE_SHORTCUT}
              target={<ContinueRunForm run={run} onContinued={onChange} />}
            />
          ))}
        {/* While the run is active its process holds the session, and Unharnessed refuses to resume it. */}
        {sessionId && !run.isActive && <Action title="Resume in Terminal" icon={Icon.Terminal} onAction={resume} />}
        {sessionId &&
          (transcriptAction ?? (
            <Action
              title="View Transcript in Browser"
              icon={Icon.Globe}
              shortcut={TRANSCRIPT_SHORTCUT}
              onAction={() => showTranscript(run)}
            />
          ))}
        <Action
          title={`Open Project in ${editorName()}`}
          icon={Icon.Code}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => openInEditor(run.meta.cwd).catch((error) => showFailureToast(error))}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Open Event Log"
          icon={Icon.Document}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "l" }, Windows: { modifiers: ["ctrl"], key: "l" } }}
          onAction={() => open(runFiles.events(run.dir)).catch((error) => showFailureToast(error))}
        />
        <Action
          title="Open Error Log"
          icon={Icon.Bug}
          onAction={() => open(runFiles.stderr(run.dir)).catch((error) => showFailureToast(error))}
        />
        <Action
          title={`Show Run Folder in ${fileManagerName}`}
          icon={Icon.Folder}
          onAction={() => showInFinder(run.dir).catch((error) => showFailureToast(error))}
        />
        {sessionId && (
          <Action.CopyToClipboard
            title="Copy Session ID"
            content={sessionId}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        )}
        <Action.CopyToClipboard title="Copy Objective" content={run.meta.objective} />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onChange}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {run.isActive ? (
          <Action
            title="Stop Run"
            icon={Icon.Stop}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={stop}
          />
        ) : (
          <Action
            title="Delete Run Record"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={remove}
          />
        )}
      </ActionPanel.Section>
    </ActionPanel>
  );
}
