import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import {
  FormValidation,
  showFailureToast,
  useForm,
  usePromise,
} from "@raycast/utils";
import { useState } from "react";
import { getOpenTodoClient } from "../api/instance";
import type { Task, TimeBlock, Workspace } from "../api/types";
import type { OptimisticMutator } from "../hooks/useOpenTodoData";
import {
  formatDueLabel,
  formatDurationMinutes,
  getLocalNowHHMM,
  getLocalToday,
  isTaskActiveOn,
} from "../lib/dates";
import { safeText } from "../lib/e2ee";
import { commandShortcut } from "../lib/ui";
import {
  blockDurations,
  canPlan,
  checkPlan,
  conflictingTask,
  planChange,
  sameBlock,
  workBlocks,
} from "../lib/work-blocks";
import { isWorkspaceFeatureEnabled } from "../lib/workspaces";

type PlanProps = {
  task: Task;
  allTasks: Task[];
  workspace: Workspace;
  scope: string;
  onRefresh: () => Promise<void>;
  onPlanSaved?: (saved: Task) => void;
  optimisticMutate?: OptimisticMutator;
};

async function savePlan(
  {
    task,
    workspace,
    scope,
    optimisticMutate,
    onRefresh,
    onPlanSaved,
  }: PlanProps,
  patch: ReturnType<typeof planChange>,
) {
  await checkPlan(getOpenTodoClient(scope), task, workspace.id);
  const request = getOpenTodoClient(scope).updateTask(task.id, patch);
  const saved = optimisticMutate
    ? await optimisticMutate(request, (prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === task.id ? { ...t, ...patch } : t,
        ),
      }))
    : await request;
  onPlanSaved?.(saved);
  if (!optimisticMutate) void onRefresh();
}

function nextSlot(task: Task) {
  const last = workBlocks(task).at(-1);
  if (last && last.date >= getLocalToday()) {
    const next = new Date(last.date + "T" + last.time);
    next.setDate(next.getDate() + 1);
    return next;
  }
  if (task.due?.date && task.due.date > getLocalToday())
    return new Date(task.due.date + "T09:00");
  const next = new Date();
  next.setMinutes(Math.floor(next.getMinutes() / 30) * 30 + 30, 0, 0);
  return next;
}

function suggestedStart(task: Task, editing?: TimeBlock) {
  if (editing) return new Date(editing.date + "T" + editing.time);
  const next = nextSlot(task);
  if (
    task.start &&
    task.start !== "someday" &&
    !isTaskActiveOn(task, getLocalToday(next), getLocalNowHHMM(next))
  )
    return new Date(task.start + "T" + (task.start_time || "09:00"));
  return next;
}

export async function supportsBlocks(scope: string) {
  await getOpenTodoClient(scope).requireFeature("blocks");
  return scope;
}

type BlockValues = { start: Date | null; duration: string };

function startChange(task: Task, date: string) {
  const before =
    !task.start || task.start === "someday"
      ? "Someday"
      : formatDueLabel({ date: task.start, time: task.start_time });
  return `Start changes from ${before} to ${formatDueLabel({ date })}${task.start_time ? " without a start time" : ""}.`;
}

// Preview and submission use the same cross-field checks. A change to either
// the duration or the date can create or clear a conflict.
function previewPlan(
  task: Task,
  { start, duration }: BlockValues,
  editing?: TimeBlock,
) {
  if (!start || !Number.isFinite(start.getTime()))
    return { error: "Choose a date and time." };
  const block = {
    date: getLocalToday(start),
    time: getLocalNowHHMM(start),
    minutes: Number(duration),
  };
  try {
    return { block, plan: planChange(task, block, editing) };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Choose another time.",
    };
  }
}

function WorkBlockForm(
  props: PlanProps & { minutes: number; editing?: TimeBlock },
) {
  const { pop } = useNavigation();
  const { task, editing, scope } = props;
  const [saving, setSaving] = useState(false);
  const support = usePromise(supportsBlocks, [scope], { onError: () => {} });
  const { handleSubmit, itemProps, values, focus } = useForm<BlockValues>({
    initialValues: {
      start: suggestedStart(task, editing),
      duration: String(props.minutes),
    },
    validation: {
      start: FormValidation.Required,
      duration: FormValidation.Required,
    },
    async onSubmit(submitted) {
      if (saving) return false;
      const { block, plan } = previewPlan(task, submitted, editing);
      if (!plan) {
        focus("start");
        return false;
      }
      if (editing && sameBlock(editing, block)) {
        pop();
        return;
      }
      setSaving(true);
      try {
        if (
          plan.start &&
          !(await confirmAlert({
            title: "Move Task Start?",
            message: startChange(task, plan.start),
            primaryAction: { title: "Move Start and Schedule" },
          }))
        )
          return false;
        await savePlan(props, plan);
        pop();
        await showToast({
          style: Toast.Style.Success,
          title: "Work block scheduled",
          message: `${formatDueLabel(block)} · ${formatDurationMinutes(block.minutes)}`,
        });
      } catch (err) {
        await showFailureToast(err, { title: "Could not schedule block" });
        return false;
      } finally {
        setSaving(false);
      }
    },
  });
  const { block, plan, error } = previewPlan(task, values, editing);
  const existing = workBlocks(task);
  const conflict =
    block && plan
      ? conflictingTask(props.allTasks, props.workspace.id, task.id, block)
      : undefined;
  const durations = [...new Set([...blockDurations, props.minutes])].sort(
    (a, b) => a - b,
  );
  return (
    <Form
      navigationTitle={editing ? "Edit Work Block" : "Plan a Work Block"}
      isLoading={saving || support.isLoading}
      actions={
        <ActionPanel>
          {support.error ? (
            <Action
              title="Retry"
              icon={Icon.ArrowClockwise}
              onAction={support.revalidate}
            />
          ) : (
            <Action.SubmitForm
              title={editing ? "Save Changes" : "Schedule Block"}
              icon={Icon.Calendar}
              onSubmit={handleSubmit}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Description
        title="Task"
        text={safeText(task.title, "Untitled Task")}
      />
      {support.error && (
        <Form.Description title="Server" text={support.error.message} />
      )}
      <Form.DatePicker
        {...itemProps.start}
        title="Start"
        type={Form.DatePicker.Type.DateTime}
        error={itemProps.start.error ?? error}
        autoFocus
      />
      <Form.Dropdown {...itemProps.duration} title="Duration">
        {durations.map((n) => (
          <Form.Dropdown.Item
            key={n}
            title={`${n} minutes`}
            value={String(n)}
            icon={Icon.Clock}
          />
        ))}
      </Form.Dropdown>
      {!conflict && <Form.Separator />}
      {conflict && (
        <Form.Description
          title="Overlap"
          text={safeText(conflict.title, "Untitled Task")}
        />
      )}
      {existing.length > 0 && (
        <Form.Description
          title="Current Plan"
          text={existing
            .map(
              (b) =>
                `${formatDueLabel(b)} · ${formatDurationMinutes(b.minutes)}`,
            )
            .join("  /  ")}
        />
      )}
      {plan && (
        <Form.Description
          title="After Saving"
          text={`${plan.start ? startChange(task, plan.start) + " " : ""}${formatDurationMinutes(plan.time_blocks.reduce((sum, b) => sum + b.minutes, plan.estimate_minutes))} planned. No time logged. Last block sets Do-On to ${formatDueLabel(plan.due)} and Estimate to ${formatDurationMinutes(plan.estimate_minutes)}.`}
        />
      )}
      {task.deadline && (
        <Form.Description
          title="Deadline"
          text={`${formatDueLabel({ date: task.deadline })} · unchanged${plan && plan.due.date > task.deadline ? " · Last block is after the deadline" : ""}`}
        />
      )}
    </Form>
  );
}

export function PlanWorkBlock(
  props: Omit<PlanProps, "workspace"> & { workspace?: Workspace },
) {
  const { task, workspace } = props;
  if (
    !workspace ||
    !isWorkspaceFeatureEnabled(workspace, "calendar") ||
    !canPlan(task)
  )
    return null;
  return (
    <ActionPanel.Submenu
      title="Plan a Work Block"
      icon={Icon.Calendar}
      shortcut={commandShortcut("b", "opt")}
    >
      {blockDurations.map((minutes) => (
        <Action.Push
          key={minutes}
          title={`Schedule ${minutes} Minutes`}
          icon={Icon.Clock}
          target={
            <WorkBlockForm {...props} workspace={workspace} minutes={minutes} />
          }
        />
      ))}
    </ActionPanel.Submenu>
  );
}

export function EditBlockActions(props: PlanProps & { block: TimeBlock }) {
  const { task, block } = props;
  if (!canPlan(task)) return null;
  async function remove() {
    try {
      const plan = planChange(task, null, block);
      if (
        !(await confirmAlert({
          title: "Remove Work Block?",
          message: `Remove ${formatDueLabel(block)}? The last remaining block sets Do-On to ${formatDueLabel(plan.due)}. Your deadline and tracked time stay unchanged.`,
          primaryAction: {
            title: "Remove Block",
            style: Alert.ActionStyle.Destructive,
          },
        }))
      )
        return;
      await savePlan(props, plan);
      await showToast({
        style: Toast.Style.Success,
        title: "Work block removed",
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could not remove block" });
    }
  }
  return (
    <>
      <Action.Push
        title="Edit Work Block"
        icon={Icon.Pencil}
        target={
          <WorkBlockForm {...props} minutes={block.minutes} editing={block} />
        }
      />
      <PlanWorkBlock {...props} />
      {workBlocks(task).length > 1 && (
        <Action
          title="Remove Work Block"
          icon={Icon.MinusCircle}
          style={Action.Style.Destructive}
          onAction={remove}
        />
      )}
    </>
  );
}
