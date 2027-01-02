import {
  Action,
  ActionPanel,
  closeMainWindow,
  Form,
  Icon,
  popToRoot,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { format } from "date-fns";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatErrorMessage } from "../api/errors";
import { requireBodyVersion } from "../api/compatibility";
import { getOpenTodoClient } from "../api/instance";
import type {
  DayPart,
  TaskEnergyLevel,
  Label,
  MeResponse,
  Project,
  Section,
  Task,
  TaskCreateInput,
  TaskPatchInput,
  TaskPriority,
  Workspace,
} from "../api/types";
import {
  getCurrentMonthSector,
  getCurrentQuarterSector,
  getCurrentWeekSector,
  getNextMonthSector,
  getNextWeekSector,
} from "../lib/dates";
import { isEncryptedValue, requireWritableText, safeText } from "../lib/e2ee";
import { taskEditPatch } from "../lib/task-edits";
import {
  WorkspacePartitioner,
  getWriteWorkspaceId,
  resolveDefaultWorkspace,
  sortWorkspaces,
  taskPlacementPatch,
} from "../lib/workspaces";

const CHOOSE_WORKSPACE = "__choose_workspace__";

interface TaskFormProps {
  mode: "create" | "edit";
  task?: Task;
  initialTitle?: string;
  initialProjectId?: string | null;
  initialParentId?: string | null;
  me?: MeResponse | null;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  requireWorkspaceChoice?: boolean;
  projects: Project[];
  sections: Section[];
  labels: Label[];
  partitioner: WorkspacePartitioner;
  /** The draft stays editable while the workspace selection is loading. */
  isLoadingMetadata?: boolean;
  metadataError?: unknown;
  onRetryMetadata?: () => void;
  /** True when rendered as the root Create Task command (pops to root / closes window on submit) */
  isRootCommand?: boolean;
  shouldCloseMainWindow?: boolean;
  onSaved?: (task: Task, workspaceId?: string) => void | Promise<void>;
}

export function TaskForm({
  mode,
  task: initialTask,
  initialTitle = "",
  initialProjectId,
  initialParentId,
  me,
  workspaces,
  activeWorkspaceId,
  requireWorkspaceChoice = false,
  projects,
  sections,
  labels,
  partitioner,
  isLoadingMetadata = false,
  metadataError,
  onRetryMetadata,
  isRootCommand = false,
  shouldCloseMainWindow = false,
  onSaved,
}: TaskFormProps) {
  const { pop } = useNavigation();
  const task = useRef(initialTask).current;

  const sortedWorkspaces = useMemo(
    () => sortWorkspaces(workspaces),
    [workspaces],
  );

  // Resolve the default workspace synchronously during render (no useEffect lag!)
  const resolvedDefaultWsId = useMemo(() => {
    if (task) return partitioner.getTaskWorkspaceId(task);
    if (initialParentId) return activeWorkspaceId;
    if (initialProjectId)
      return partitioner.getProjectWorkspaceId(initialProjectId);
    if (requireWorkspaceChoice) return CHOOSE_WORKSPACE;
    const activeMatch = sortedWorkspaces.find(
      (w) => w.id === activeWorkspaceId,
    );
    if (activeMatch) return activeMatch.id;
    return (
      resolveDefaultWorkspace(sortedWorkspaces)?.id ??
      partitioner.defaultWorkspaceId
    );
  }, [
    task,
    initialParentId,
    initialProjectId,
    sortedWorkspaces,
    activeWorkspaceId,
    requireWorkspaceChoice,
    partitioner,
  ]);

  // Only store an override when the user explicitly selects a different workspace.
  // This prevents Raycast's Form.Dropdown initial mount event from clobbering the default workspace!
  const [userWorkspaceId, setUserWorkspaceId] = useState<string | null>(null);
  const workspaceId = useMemo(() => {
    if (
      userWorkspaceId &&
      sortedWorkspaces.some((w) => w.id === userWorkspaceId)
    ) {
      return userWorkspaceId;
    }
    return resolvedDefaultWsId;
  }, [userWorkspaceId, sortedWorkspaces, resolvedDefaultWsId]);

  const titleLocked = isEncryptedValue(task?.title);
  const descriptionLocked = isEncryptedValue(task?.description);
  const prefillConsumed = useRef(Boolean(initialTitle));
  const userTouchedBillable = useRef(false);

  const [title, setTitle] = useState<string>(
    task ? (titleLocked ? "" : (task.title ?? "")) : initialTitle,
  );
  const [description, setDescription] = useState<string>(
    descriptionLocked ? "" : (task?.description ?? ""),
  );
  const [projectId, setProjectId] = useState<string>(
    task?.project_id ?? initialProjectId ?? "",
  );
  const [sectionId, setSectionId] = useState<string>(task?.section_id ?? "");
  const [priority, setPriority] = useState<string>(String(task?.priority ?? 4));
  const [dueDate, setDueDate] = useState<Date | null>(
    task?.due?.date ? new Date(`${task.due.date}T12:00:00`) : null,
  );
  const [dueTime, setDueTime] = useState<string>(task?.due?.time ?? "");
  const [deadlineDate, setDeadlineDate] = useState<Date | null>(
    task?.deadline ? new Date(`${task.deadline}T12:00:00`) : null,
  );
  const [startMode, setStartMode] = useState<string>(
    task?.start === "someday" ? "someday" : task?.start ? "date" : "none",
  );
  const [startDate, setStartDate] = useState<Date | null>(
    task?.start && task.start !== "someday"
      ? new Date(`${task.start}T12:00:00`)
      : null,
  );
  const [startTime, setStartTime] = useState(task?.start_time ?? "");
  const [dayPart, setDayPart] = useState<string>(
    task?.evening ? "evening" : task?.day_part ? task.day_part : "",
  );
  const [energy, setEnergy] = useState<string>(task?.energy ?? "");
  const [sector, setSector] = useState<string>(task?.sector ?? "");
  const [estimateMinutes, setEstimateMinutes] = useState<string>(
    task?.estimate_minutes ? String(task.estimate_minutes) : "",
  );
  const [recurrence, setRecurrence] = useState<string>(task?.recurrence ?? "");
  const [selectedLabels, setSelectedLabels] = useState<string[]>(
    task?.labels ?? [],
  );
  const [billable, setBillable] = useState<boolean>(Boolean(task?.billable));
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Apply async clipboard/selection initialTitle only if user hasn't started typing
  useEffect(() => {
    if (
      mode === "create" &&
      !prefillConsumed.current &&
      initialTitle &&
      !title
    ) {
      prefillConsumed.current = true;
      setTitle(initialTitle);
    }
  }, [mode, initialTitle, title]);

  const activeWorkspace = useMemo(
    () => sortedWorkspaces.find((w) => w.id === workspaceId),
    [sortedWorkspaces, workspaceId],
  );

  const wsProjects = useMemo(
    () =>
      partitioner
        .filterProjects(projects, workspaceId)
        .filter((p) => !p.deleted_at && !p.archived)
        .sort((a, b) => safeText(a.name).localeCompare(safeText(b.name))),
    [partitioner, projects, workspaceId],
  );

  const projectSections = useMemo(
    () =>
      projectId
        ? sections
            .filter(
              (s) =>
                s.project_id === projectId &&
                !s.deleted_at &&
                (s.archived_at == null || s.id === task?.section_id),
            )
            .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
        : [],
    [sections, projectId, task?.section_id],
  );

  const wsLabels = useMemo(
    () =>
      partitioner
        .filterLabels(labels, workspaceId)
        .filter((l) => !l.deleted_at)
        .sort((a, b) => safeText(a.name).localeCompare(safeText(b.name))),
    [partitioner, labels, workspaceId],
  );

  const sectorOptions = useMemo(
    () => [
      { value: "", title: "None" },
      {
        value: getCurrentWeekSector(),
        title: `This Week (${getCurrentWeekSector()})`,
      },
      {
        value: getNextWeekSector(),
        title: `Next Week (${getNextWeekSector()})`,
      },
      {
        value: getCurrentMonthSector(),
        title: `This Month (${getCurrentMonthSector()})`,
      },
      {
        value: getNextMonthSector(),
        title: `Next Month (${getNextMonthSector()})`,
      },
      {
        value: getCurrentQuarterSector(),
        title: `This Quarter (${getCurrentQuarterSector()})`,
      },
    ],
    [],
  );

  // Respect OpenTodo /api/v1/me opt-in feature defaults
  const showDayParts = me
    ? Boolean(me.day_parts) || Boolean(task?.day_part)
    : true;
  const showEnergy = me
    ? Boolean(me.energy_levels) || Boolean(task?.energy)
    : true;
  const showTimeSectors = me
    ? Boolean(me.time_sectors) || Boolean(task?.sector)
    : true;

  function handleWorkspaceChange(nextWsId: string) {
    if (!nextWsId || nextWsId === workspaceId) return;
    setUserWorkspaceId(nextWsId);
    setProjectId("");
    setSectionId("");
    setSelectedLabels([]);
    if (mode === "create" && !userTouchedBillable.current) {
      setBillable(false);
    }
  }

  function handleProjectChange(nextProjectId: string) {
    if (nextProjectId === projectId) return;
    setProjectId(nextProjectId);
    setSectionId("");
    // Inherit project.billable default from OpenTodo API when creating a task
    if (mode === "create" && !userTouchedBillable.current) {
      const proj = wsProjects.find((p) => p.id === nextProjectId);
      setBillable(Boolean(proj?.billable));
    }
  }

  async function handleSubmit() {
    if (isSubmitting) return;
    const cleanTitle = title.trim();
    if (
      !titleLocked &&
      !cleanTitle &&
      (mode === "create" || task?.title?.trim())
    ) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Title is required",
      });
      return;
    }

    const trimmedTime = dueTime.trim();
    const startAt = startMode === "date" && startDate ? startTime.trim() : "";
    if (
      [trimmedTime, startAt].some(
        (time) => time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time),
      )
    ) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid time format",
        message: "Use 24-hour HH:MM (e.g. 14:30)",
      });
      return;
    }

    const parsedEstimate = estimateMinutes.trim()
      ? Number(estimateMinutes.trim())
      : null;
    if (
      parsedEstimate !== null &&
      (!Number.isFinite(parsedEstimate) ||
        parsedEstimate < 1 ||
        parsedEstimate > 10080)
    ) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid estimate",
        message: "Estimate must be between 1 and 10080 minutes",
      });
      return;
    }

    if (workspaceId === CHOOSE_WORKSPACE) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Choose a workspace",
        message:
          "Multiple workspaces match your preference. Set a workspace ID in Preferences to avoid this prompt.",
      });
      return;
    }

    // An omitted workspace on create can silently route a draft to the server default.
    if (mode === "create" && (isLoadingMetadata || !activeWorkspace)) {
      await showToast({
        style: Toast.Style.Failure,
        title: isLoadingMetadata
          ? "Workspace is still loading"
          : "No workspace available",
        message: metadataError
          ? formatErrorMessage(metadataError)
          : isLoadingMetadata
            ? "Try saving again when the workspace has loaded."
            : "Check your token's workspace access and reload workspaces.",
      });
      return;
    }

    const targetProject = projectId
      ? wsProjects.find((p) => p.id === projectId)
      : undefined;
    if (mode === "create" && projectId && !targetProject) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Project unavailable in this workspace",
        message: "Choose another project or Inbox.",
      });
      return;
    }
    const client = getOpenTodoClient();

    const due = dueDate
      ? {
          date: format(dueDate, "yyyy-MM-dd"),
          ...(trimmedTime ? { time: trimmedTime } : {}),
          ...(trimmedTime && mode === "edit" && task?.due?.tz
            ? { tz: task.due.tz }
            : {}),
        }
      : null;

    const deadline = deadlineDate ? format(deadlineDate, "yyyy-MM-dd") : null;
    const start =
      startMode === "someday"
        ? "someday"
        : startMode === "date" && startDate
          ? format(startDate, "yyyy-MM-dd")
          : null;

    const evening = dayPart === "evening";
    const resolvedDayPart: DayPart | null =
      dayPart === "morning" || dayPart === "afternoon" ? dayPart : null;

    setIsSubmitting(true);
    if (mode === "create") {
      const writeWsId = getWriteWorkspaceId(activeWorkspace, {
        isScopedToken: client.isWorkspaceScopedToken,
      });
      const payload: TaskCreateInput = {
        title: cleanTitle,
        priority: Number(priority) as TaskPriority,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(projectId
          ? { project_id: projectId }
          : writeWsId
            ? { workspace_id: writeWsId }
            : {}),
        ...(sectionId ? { section_id: sectionId } : {}),
        ...(initialParentId ? { parent_id: initialParentId } : {}),
        ...(due ? { due } : {}),
        ...(deadline ? { deadline } : {}),
        ...(start ? { start } : {}),
        ...(startAt ? { start_time: startAt } : {}),
        ...(evening
          ? { evening: true }
          : resolvedDayPart
            ? { day_part: resolvedDayPart }
            : {}),
        ...(energy ? { energy: energy as TaskEnergyLevel } : {}),
        ...(sector ? { sector } : {}),
        ...(parsedEstimate
          ? { estimate_minutes: Math.round(parsedEstimate) }
          : {}),
        ...(recurrence.trim() ? { recurrence: recurrence.trim() } : {}),
        ...(selectedLabels.length > 0 ? { labels: selectedLabels } : {}),
        ...(billable ? { billable: true } : {}),
        ...(targetProject?.reusable ? { reuse: true } : {}),
      };

      try {
        requireWritableText(await client.getMe());
        const created = await client.createTask(payload, {
          defaultReminder: Boolean(due),
        });
        const msg =
          created.reused === "reopened"
            ? "Reopened existing item on reusable list"
            : created.reused === "open"
              ? "Item was already open on reusable list"
              : activeWorkspace
                ? `Added in ${safeText(activeWorkspace.name)}`
                : undefined;

        await showToast({
          style: Toast.Style.Success,
          title: created.reused
            ? `Reusable list: ${safeText(created.title)}`
            : `Added: ${safeText(created.title)}`,
          message: msg,
        });
        await onSaved?.(created);

        if (isRootCommand) {
          if (shouldCloseMainWindow) {
            await closeMainWindow();
            await popToRoot({ clearSearchBar: true });
          } else {
            prefillConsumed.current = true;
            setTitle("");
            setDescription("");
          }
        } else {
          pop();
        }
      } catch (err) {
        await showFailureToast(err, { title: "Failed to create task" });
      } finally {
        setIsSubmitting(false);
      }
    } else if (task) {
      const patch: TaskPatchInput = {
        ...taskEditPatch(task, {
          title,
          description,
          priority: Number(priority) as TaskPriority,
          due,
          deadline,
          start,
          start_time: startAt || null,
          evening,
          day_part: resolvedDayPart,
          energy: (energy || null) as TaskEnergyLevel | null,
          sector: sector || null,
          estimate_minutes: parsedEstimate ? Math.round(parsedEstimate) : null,
          recurrence: recurrence.trim() || null,
          labels: selectedLabels,
          billable,
        }),
        ...taskPlacementPatch(task, {
          originalWorkspaceId: resolvedDefaultWsId,
          workspace: activeWorkspace,
          projectId,
          sectionId,
          isScopedToken: client.isWorkspaceScopedToken,
        }),
      };

      try {
        if (Object.keys(patch).length === 0) {
          pop();
          return;
        }
        if (
          patch.title !== undefined ||
          patch.description !== undefined ||
          patch.recurrence
        ) {
          requireWritableText(await client.getMe());
        }
        const updated = await client.updateTask(task.id, patch, {
          ifMatch:
            patch.description !== undefined
              ? requireBodyVersion(task.body_version)
              : undefined,
        });
        await showToast({ style: Toast.Style.Success, title: "Task Updated" });
        await onSaved?.(updated, workspaceId);
        pop();
      } catch (err) {
        await showFailureToast(err, { title: "Failed to update task" });
      } finally {
        setIsSubmitting(false);
      }
    } else {
      setIsSubmitting(false);
    }
  }

  const navTitleBase =
    mode === "create"
      ? initialParentId
        ? "Add Subtask"
        : "Create Task"
      : "Edit Task";
  const navTitle = activeWorkspace
    ? `${navTitleBase} · ${safeText(activeWorkspace.name)}`
    : navTitleBase;

  return (
    <Form
      isLoading={isSubmitting || isLoadingMetadata}
      {...(!isRootCommand && { navigationTitle: navTitle })}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "create" ? "Create Task" : "Save Changes"}
            icon={mode === "create" ? Icon.Plus : Icon.Check}
            onSubmit={handleSubmit}
          />
          {onRetryMetadata && !isLoadingMetadata && (
            <Action
              title="Reload Workspaces"
              icon={Icon.ArrowClockwise}
              onAction={onRetryMetadata}
            />
          )}
        </ActionPanel>
      }
    >
      {titleLocked ? (
        <Form.Description text="Title is encrypted. Edit it in OpenTodo." />
      ) : (
        <Form.TextField
          id="title"
          title="Title"
          placeholder="What needs to be done?"
          value={title}
          onChange={(val) => {
            prefillConsumed.current = true;
            setTitle(val);
          }}
          autoFocus
        />
      )}
      {descriptionLocked ? (
        <Form.Description text="Notes are encrypted. Edit it in OpenTodo." />
      ) : (
        <Form.TextArea
          id="description"
          title="Notes (Markdown)"
          placeholder="Optional Markdown notes or [[links]]…"
          value={description}
          onChange={setDescription}
        />
      )}

      <Form.Separator />

      {!initialParentId &&
        sortedWorkspaces.length > 0 &&
        (activeWorkspace || workspaceId === CHOOSE_WORKSPACE) && (
          <Form.Dropdown
            id="workspace"
            title="Workspace"
            value={workspaceId}
            onChange={handleWorkspaceChange}
          >
            {workspaceId === CHOOSE_WORKSPACE && (
              <Form.Dropdown.Item
                value={CHOOSE_WORKSPACE}
                title="Multiple matches — choose a workspace"
              />
            )}
            {sortedWorkspaces.map((w) => (
              <Form.Dropdown.Item
                key={w.id}
                value={w.id}
                title={
                  requireWorkspaceChoice
                    ? `${safeText(w.name)} (${w.id})`
                    : w.default
                      ? `${safeText(w.name)} (Default)`
                      : safeText(w.name)
                }
              />
            ))}
          </Form.Dropdown>
        )}

      {!initialParentId && (mode === "create" || activeWorkspace) && (
        <Form.Dropdown
          id="project"
          title="Project"
          value={projectId}
          onChange={handleProjectChange}
        >
          <Form.Dropdown.Item value="" title="Inbox" icon={Icon.Tray} />
          {projectId && !wsProjects.some((p) => p.id === projectId) && (
            <Form.Dropdown.Item
              value={projectId}
              title="Current Project (Unavailable)"
            />
          )}
          {wsProjects.map((p) => (
            <Form.Dropdown.Item
              key={p.id}
              value={p.id}
              title={
                p.reusable ? `${safeText(p.name)} (Reusable)` : safeText(p.name)
              }
            />
          ))}
        </Form.Dropdown>
      )}

      {projectSections.length > 0 && (mode === "create" || activeWorkspace) && (
        <Form.Dropdown
          id="section"
          title="Section"
          value={sectionId}
          onChange={setSectionId}
        >
          <Form.Dropdown.Item value="" title="No Section" />
          {sectionId && !projectSections.some((s) => s.id === sectionId) && (
            <Form.Dropdown.Item
              value={sectionId}
              title="Current Section (Unavailable)"
            />
          )}
          {projectSections.map((s) => (
            <Form.Dropdown.Item
              key={s.id}
              value={s.id}
              title={safeText(s.name)}
            />
          ))}
        </Form.Dropdown>
      )}

      {wsLabels.length > 0 && (
        <Form.TagPicker
          id="labels"
          title="Labels"
          value={selectedLabels}
          onChange={setSelectedLabels}
        >
          {selectedLabels
            .filter((id) => !wsLabels.some((l) => l.id === id))
            .map((id) => (
              <Form.TagPicker.Item
                key={id}
                value={id}
                title="Unavailable Label"
              />
            ))}
          {wsLabels.map((l) => (
            <Form.TagPicker.Item
              key={l.id}
              value={l.id}
              title={safeText(l.name)}
            />
          ))}
        </Form.TagPicker>
      )}

      <Form.Separator />

      <Form.Dropdown
        id="priority"
        title="Priority"
        value={priority}
        onChange={setPriority}
      >
        <Form.Dropdown.Item value="1" title="P1 — Highest" />
        <Form.Dropdown.Item value="2" title="P2 — High" />
        <Form.Dropdown.Item value="3" title="P3 — Medium" />
        <Form.Dropdown.Item value="4" title="P4 — None (Default)" />
      </Form.Dropdown>

      <Form.DatePicker
        id="dueDate"
        title="Do-On Date (Due)"
        type={Form.DatePicker.Type.Date}
        value={dueDate}
        onChange={setDueDate}
      />
      <Form.TextField
        id="dueTime"
        title="Due Time (24h)"
        placeholder="HH:MM (optional, e.g. 14:30)"
        value={dueTime}
        onChange={setDueTime}
      />
      <Form.DatePicker
        id="deadlineDate"
        title="Hard Deadline"
        type={Form.DatePicker.Type.Date}
        value={deadlineDate}
        onChange={setDeadlineDate}
      />

      <Form.Dropdown
        id="startMode"
        title="Start / Defer"
        value={startMode}
        onChange={setStartMode}
      >
        <Form.Dropdown.Item value="none" title="Active Now" />
        <Form.Dropdown.Item value="date" title="Defer Until Start Date" />
        <Form.Dropdown.Item value="someday" title="Park in Someday" />
      </Form.Dropdown>

      {startMode === "date" && (
        <>
          <Form.DatePicker
            id="startDate"
            title="Start Date"
            type={Form.DatePicker.Type.Date}
            value={startDate}
            onChange={setStartDate}
          />
          {startDate && (
            <Form.TextField
              id="startTime"
              title="Start Time (24h)"
              placeholder="HH:MM"
              value={startTime}
              onChange={setStartTime}
            />
          )}
        </>
      )}

      <Form.Dropdown
        id="dayPart"
        title="Day Part"
        value={dayPart}
        onChange={setDayPart}
      >
        <Form.Dropdown.Item value="" title="Any Time of Day" />
        {showDayParts && <Form.Dropdown.Item value="morning" title="Morning" />}
        {showDayParts && (
          <Form.Dropdown.Item value="afternoon" title="Afternoon" />
        )}
        <Form.Dropdown.Item value="evening" title="This Evening" />
      </Form.Dropdown>

      {showTimeSectors && (
        <Form.Dropdown
          id="sector"
          title="Time Sector"
          value={sector}
          onChange={setSector}
        >
          {sectorOptions.map((opt) => (
            <Form.Dropdown.Item
              key={opt.value}
              value={opt.value}
              title={opt.title}
            />
          ))}
          {sector && !sectorOptions.some((o) => o.value === sector) && (
            <Form.Dropdown.Item value={sector} title={sector} />
          )}
        </Form.Dropdown>
      )}

      <Form.Separator />

      {showEnergy && (
        <Form.Dropdown
          id="energy"
          title="Energy Level"
          value={energy}
          onChange={setEnergy}
        >
          <Form.Dropdown.Item value="" title="None" />
          <Form.Dropdown.Item value="deep" title="Deep Focus" />
          <Form.Dropdown.Item value="medium" title="Medium Energy" />
          <Form.Dropdown.Item value="low" title="Low Energy" />
          {task?.energy === "minimal" && (
            <Form.Dropdown.Item value="minimal" title="Minimal Energy" />
          )}
        </Form.Dropdown>
      )}

      <Form.TextField
        id="estimate"
        title="Estimate (minutes)"
        placeholder="e.g. 30, 90"
        value={estimateMinutes}
        onChange={setEstimateMinutes}
      />

      <Form.TextField
        id="recurrence"
        title="Recurrence Rule"
        placeholder="e.g. every weekday, every 2 weeks, every month after completion"
        value={recurrence}
        onChange={setRecurrence}
      />

      <Form.Checkbox
        id="billable"
        label="Billable task"
        value={billable}
        onChange={(val) => {
          userTouchedBillable.current = true;
          setBillable(val);
        }}
      />
    </Form>
  );
}
