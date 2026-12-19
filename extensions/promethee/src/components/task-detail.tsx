import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { useState } from "react";

import { fetchTask } from "../api/promethee";
import type { Task } from "../api/types";
import { formatIsoDate } from "../lib/dates";
import { priorityLabel, recurrenceLabel, streakLabel } from "../lib/format";
import { NO_PROJECT } from "../lib/tasks";
import { useAsyncData } from "../lib/use-async";
import { ErrorList } from "./feedback";

export function TaskDetail({ task }: { task: Task }) {
  const [nonce, setNonce] = useState(0);
  const state = useAsyncData(`${task.id}:${nonce}`, () => fetchTask(task.id));
  if (state.error) return <ErrorList error={state.error} onRetry={() => setNonce((value) => value + 1)} />;
  const current = state.data ?? task;

  return (
    <Detail
      isLoading={state.isLoading}
      navigationTitle="Task Details"
      markdown={`# ${current.text || "Task"}\n\n${current.completed ? "Completed" : "Open"}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Project" text={current.projectName || NO_PROJECT} />
          <Detail.Metadata.Label
            title="Scheduled Date"
            text={current.scheduledDate ? formatIsoDate(current.scheduledDate) : "None"}
          />
          <Detail.Metadata.Label title="Deadline" text={current.dueDate ? formatIsoDate(current.dueDate) : "None"} />
          <Detail.Metadata.Label title="Priority" text={priorityLabel(current.priority) ?? "None"} />
          <Detail.Metadata.Label title="Recurrence" text={recurrenceLabel(current.recurrence)} />
          <Detail.Metadata.Label title="Streak" text={streakLabel(current.streak)} />
          <Detail.Metadata.Label title="Status" text={current.completed ? "Completed" : "Open"} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Task Title" content={current.text} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setNonce((value) => value + 1)} />
        </ActionPanel>
      }
    />
  );
}
