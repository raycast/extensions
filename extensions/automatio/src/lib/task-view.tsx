import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { getClient } from "./automatio";
import { type AutomatioError, hasEnded, type Task } from "./client";
import { ErrorActions } from "./error-actions";
import { TaskForm } from "./task-form";
import { STATUS, taskUrl } from "./task-status";

type State = { task?: Task; problem?: AutomatioError; error?: Error };

/** Follows the task while the view is open, and starts over when `attempt` changes. */
function useTask(jobId: string, attempt: number): State {
  const [state, setState] = useState<State>({});
  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ task: previous.task }));
    getClient()
      .followTask(jobId, {
        signal: controller.signal,
        onTask: (task) => setState({ task }),
        onProblem: (problem) => setState((previous) => ({ task: previous.task, problem })),
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState((previous) => ({ task: previous.task, error: error as Error }));
      });
    return () => controller.abort();
  }, [jobId, attempt]);
  return state;
}

function toMarkdown(title: string, { task, problem, error }: State): string {
  if (error) return `# Could not read the task\n\n${error.message}`;
  const quote = title.replace(/^/gm, "> ");
  if (!task || task.status === "running") {
    const note = problem
      ? `${problem.message} The task goes on, and this page keeps trying.`
      : "The agent is working. You can close this window: the result stays in **My Tasks**.";
    return `${quote}\n\n${note}`;
  }
  if (task.resultWithheld) {
    return `${quote}\n\nAutomatio does not hand this result to other apps. Open the task in Automatio to read it.`;
  }
  if (task.result) return task.result;
  switch (task.status) {
    case "awaiting_input":
      return `${quote}\n\nThe agent needs an answer from you. Open the task in Automatio to give it.`;
    case "cancelled":
      return `${quote}\n\nThe task was stopped before it had a result.`;
    case "failed":
      return `${quote}\n\nThe task failed and left no result. Open it in Automatio to see what happened.`;
    default:
      return `${quote}\n\nThe task ended without a written result. Open it in Automatio to see its work.`;
  }
}

export function TaskView({ jobId, title }: { jobId: string; title: string }) {
  const [attempt, setAttempt] = useState(0);
  const state = useTask(jobId, attempt);
  const { task, error } = state;
  const status = task && STATUS[task.status];
  const canContinue = task && hasEnded(task.status) && task.status !== "awaiting_input";
  const result = task && hasEnded(task.status) ? task.result : undefined;

  return (
    <Detail
      navigationTitle="Task"
      isLoading={!error && (!task || task.status === "running")}
      markdown={toMarkdown(title, state)}
      metadata={
        task && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Task" text={title} />
            {status && (
              <Detail.Metadata.TagList title="Status">
                <Detail.Metadata.TagList.Item text={status.label} color={status.color} />
              </Detail.Metadata.TagList>
            )}
            <Detail.Metadata.Label title="Credits Used" text={String(task.creditsSpent ?? 0)} />
            {task.model && <Detail.Metadata.Label title="Model" text={task.model} />}
          </Detail.Metadata>
        )
      }
      actions={
        error ? (
          <ErrorActions error={error} onRetry={() => setAttempt((count) => count + 1)} />
        ) : (
          <ActionPanel>
            {result && <Action.CopyToClipboard title="Copy Result" content={result} />}
            {result && <Action.Paste title="Paste Result" content={result} />}
            <Action.OpenInBrowser
              title="Open in Automatio"
              url={taskUrl(jobId)}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            {canContinue && (
              <Action.Push
                title="Continue Task"
                icon={Icon.Reply}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "r" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "r" },
                }}
                target={<TaskForm continues={jobId} navigationTitle="Continue Task" />}
              />
            )}
          </ActionPanel>
        )
      }
    />
  );
}
