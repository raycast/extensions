import { Action, ActionPanel, AI, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { buildEditPrompt, describeEdit, parseEdit, TaskEdit } from "../../api/aiEdit";
import { applyTaskUpdate, TASK_CHANGED } from "../../api/aiTools.service";
import { Area } from "../../api/areas";
import { Project } from "../../api/captureTask.service";
import { TaskRoot } from "../../api/taskRoot";
import { MarkdownTask } from "../../api/tasks.service";
import { TaskSettings } from "../../api/taskSettings";
import { refreshMenuBar } from "./launch";
import { displayTitle } from "./taskUi";
import { runUndoable } from "./undoUi";

/** Changes one task from a typed instruction. A list, not a form, so Enter submits straight from the text. */
export function EditWithAI(props: {
  task: MarkdownTask;
  root: TaskRoot;
  settings: TaskSettings;
  projects: Project[];
  areas: Area[];
  onSaved: () => Promise<void>;
}) {
  const { task, root, settings, projects, areas, onSaved } = props;
  const { pop } = useNavigation();
  const [text, setText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const request = useRef<AbortController | null>(null);

  // Going back before the AI answers cancels the edit.
  useEffect(() => () => request.current?.abort(), []);

  async function askForEdit(signal: AbortSignal): Promise<TaskEdit | undefined> {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Editing task" });
    try {
      const prompt = buildEditPrompt(task, text, projects, areas, settings.inboxNotePath);
      const reply = await AI.ask(prompt, { creativity: "none", signal });
      if (!signal.aborted) return parseEdit(reply, task, projects, areas, settings.inboxNotePath);
    } catch (error) {
      if (!signal.aborted) {
        await showFailureToast(error, { title: "Task not changed" });
        return undefined;
      }
    }
    await toast.hide();
    return undefined;
  }

  async function submit() {
    if (!text.trim() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setIsLoading(true);
    try {
      const edit = await askForEdit(controller.signal);
      if (!edit) return;
      let warnings: string[] | undefined;
      const saved = await runUndoable({
        work: async () => {
          try {
            ({ warnings } = await applyTaskUpdate({ root, settings }, task, edit));
          } catch (error) {
            if (error instanceof Error && error.message === TASK_CHANGED) {
              throw new Error("Task changed on disk. Refresh and try again.");
            }
            throw error;
          }
        },
        success: "Updated task",
        message: describeEdit(edit, projects),
        reload: onSaved,
      });
      if (!saved) return;
      if (!controller.signal.aborted) pop();
      if (warnings?.length) await showToast({ style: Toast.Style.Failure, title: warnings.join(". ") });
      if (task.doing || edit.doing) await refreshMenuBar();
      await onSaved();
    } finally {
      request.current = null;
      setIsLoading(false);
    }
  }

  return (
    <List
      navigationTitle="Edit with AI"
      searchBarPlaceholder="Move to Friday, high priority…"
      searchText={text}
      onSearchTextChange={setText}
      filtering={false}
      isLoading={isLoading}
    >
      <List.Item
        title={displayTitle(task)}
        subtitle={task.note}
        icon={Icon.Stars}
        actions={
          <ActionPanel>
            <Action title="Apply Edit" icon={Icon.Checkmark} onAction={submit} />
          </ActionPanel>
        }
      />
    </List>
  );
}
