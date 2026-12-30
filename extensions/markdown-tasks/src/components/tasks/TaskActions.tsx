import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, LaunchType, open } from "@raycast/api";
import { TaskRoot } from "../../api/taskRoot";
import { ensureNote, Project } from "../../api/captureTask.service";
import {
  applyLineEdit,
  childNotes,
  deleteTask,
  editTaskLine,
  followUpDate,
  lineEdits,
  moveTask,
  taskMarkdown,
  taskUrls,
  MarkdownTask,
} from "../../api/tasks.service";
import { TaskSettings } from "../../api/taskSettings";
import { lastUndo } from "../../api/taskUndo";
import { runUndoable, UNDO_SHORTCUT, undoAndReload } from "./undoUi";
import { EditTaskForm } from "./EditTaskForm";
import { launchSafely } from "./launch";
import { SearchTasks } from "./SearchTasks";
import {
  displayTitle,
  nextMonday,
  openNoteTitle,
  openNoteUrl,
  showTaskTitle,
  openTaskUrl,
  priorityItems,
  priorityList,
  relativeDay,
  scheduleItems,
  statusIcons,
  taskKey,
  waitingIcon,
  ANYTIME_SHORTCUT,
  SCHEDULE_SHORTCUT,
  TODAY_SHORTCUT,
  PRIORITY_SHORTCUT,
} from "./taskUi";

export interface TaskActionContext {
  root: TaskRoot;
  settings: TaskSettings;
  projects: Project[];
  reload: () => Promise<void>;
  /** Current search text, carried into global search and new tasks */
  searchText?: string;
  /** Project the list is filtered to, preselected for new tasks */
  project?: string;
  /** Optimistic list update; lists that pass it change instantly */
  patch?: (update: (tasks: MarkdownTask[]) => MarkdownTask[]) => void;
  /** Lists with a detail side panel pass its state and toggle */
  detail?: { showing: boolean; toggle: () => void };
}

/** Cmd+N: opens Capture Task with the search text as the title (and the filtered project, if any). */
export function AddTaskAction(props: { text?: string; project?: string }) {
  const text = props.text?.trim();
  return (
    <Action
      title={text ? `Add "${text.length > 40 ? text.slice(0, 40) + "…" : text}" as Task` : "Add New Task"}
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() =>
        launchSafely({
          name: "captureTaskCommand",
          type: LaunchType.UserInitiated,
          arguments: { text: text ?? "" },
          context: props.project ? { project: props.project } : undefined,
        })
      }
    />
  );
}

/** Cmd+F: global search across every task, like Things' Quick Find. */
export function SearchAllTasksAction(props: { searchText?: string }) {
  return (
    <Action.Push
      title="Search All Tasks"
      icon={Icon.MagnifyingGlass}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "f" }, Windows: { modifiers: ["ctrl"], key: "f" } }}
      target={<SearchTasks initialSearch={props.searchText} navigationTitle="Search Tasks" />}
    />
  );
}

/** "Follow up in 3 Days" / "Follow up in 1 Week"; lowercase for toasts. */
function followUpLabel(days: number, lower = false): string {
  const span = days === 7 ? "1 Week" : `${days} Days`;
  const label = `Follow up in ${span}`;
  return lower ? label.toLowerCase() : label;
}

export function TaskActions(props: { task: MarkdownTask; ctx: TaskActionContext }) {
  const { task, ctx } = props;
  const { root, settings, projects, reload } = ctx;

  const after = async (ok: boolean) => {
    if (ok) await reload();
  };
  const key = taskKey(task);
  /** Shows the change in the list immediately; on failure, reload puts the list back. */
  const optimistic = (update: (t: MarkdownTask) => MarkdownTask | null) =>
    ctx.patch?.((all) =>
      all.flatMap((t) => {
        if (taskKey(t) !== key) return [t];
        const next = update(t);
        return next ? [next] : [];
      })
    );
  const run = async (work: () => Promise<void>, success: string) => {
    const ok = await runUndoable({ work, success, message: displayTitle(task), reload });
    if (!ok) await reload();
    return ok;
  };
  const editLine = async (fn: (l: string) => string, title: string) => {
    optimistic((t) => applyLineEdit(t, fn));
    return after(await run(() => editTaskLine(root.path, task, fn), title));
  };
  const undo = lastUndo();
  const schedule = (date: Date | null, title: string) =>
    editLine((l) => lineEdits.setWhen(l, date), task.waiting ? title.replace("Scheduled", "Follow-up") : title);
  const markWaiting = (date: Date | null, title: string) => editLine((l) => lineEdits.setWaiting(l, true, date), title);
  const defaultDays = settings.waitingFollowUpDays;
  const waitingShortcut: Keyboard.Shortcut = {
    macOS: { modifiers: ["cmd", "shift"], key: "w" },
    Windows: { modifiers: ["ctrl", "shift"], key: "w" },
  };

  const destinations = [
    { title: "Inbox", relativePath: settings.inboxNotePath, icon: Icon.Tray },
    ...projects.map((p) => ({ title: p.title, relativePath: p.relativePath, icon: Icon.List })),
  ].filter((d) => d.relativePath !== task.relativePath);

  const urls = taskUrls(task);
  const notes = childNotes(task).join("\n");
  const taskUrl = openTaskUrl(root, task);

  return (
    <ActionPanel>
      <ActionPanel.Section title={displayTitle(task)}>
        {ctx.detail ? (
          <Action
            title={ctx.detail.showing ? "Hide Details" : "Show Details"}
            icon={Icon.AppWindowSidebarRight}
            onAction={ctx.detail.toggle}
          />
        ) : null}
        {task.status !== "completed" ? (
          <Action
            title="Mark as Completed"
            icon={statusIcons.completed}
            onAction={() => editLine((l) => lineEdits.complete(l), "Marked as Completed")}
          />
        ) : null}
        {task.status !== "cancelled" ? (
          <Action
            title="Mark as Canceled"
            icon={statusIcons.cancelled}
            shortcut={{
              macOS: { modifiers: ["opt", "cmd"], key: "k" },
              Windows: { modifiers: ["alt", "ctrl"], key: "k" },
            }}
            onAction={() => editLine((l) => lineEdits.cancel(l), "Marked as Canceled")}
          />
        ) : null}
        {task.status !== "open" ? (
          <Action
            title="Mark as Open"
            icon={statusIcons.open}
            onAction={() => editLine(lineEdits.reopen, "Marked as Open")}
          />
        ) : null}
        {task.status === "open" && task.waiting ? (
          <Action
            title="Stop Waiting"
            icon={Icon.ArrowCounterClockwise}
            shortcut={waitingShortcut}
            onAction={() => editLine((l) => lineEdits.setWaiting(l, false), "No longer waiting")}
          />
        ) : null}
        {task.status === "open" && !task.waiting ? (
          <ActionPanel.Submenu title="Mark as Waiting" icon={waitingIcon} shortcut={waitingShortcut}>
            {defaultDays ? (
              <Action
                title={`${followUpLabel(defaultDays)} (Default)`}
                icon={waitingIcon}
                onAction={() => markWaiting(followUpDate(defaultDays), `Waiting, ${followUpLabel(defaultDays, true)}`)}
              />
            ) : null}
            <Action
              title="Follow up Tomorrow"
              icon={scheduleItems.tomorrow.icon}
              onAction={() => markWaiting(relativeDay(1), "Waiting, follow up tomorrow")}
            />
            {defaultDays !== 3 ? (
              <Action
                title={followUpLabel(3)}
                icon={Icon.Calendar}
                onAction={() => markWaiting(followUpDate(3), `Waiting, ${followUpLabel(3, true)}`)}
              />
            ) : null}
            <Action
              title="Follow up Next Week"
              icon={scheduleItems.nextWeek.icon}
              onAction={() => markWaiting(nextMonday(), "Waiting, follow up next week")}
            />
            <Action.PickDate
              title="Follow up on…"
              type={Action.PickDate.Type.Date}
              onChange={(date) => date && markWaiting(date, "Waiting, follow-up set")}
            />
            <Action
              title="No Follow-Up Date"
              icon={Icon.Hourglass}
              onAction={() => markWaiting(null, "Marked as Waiting")}
            />
          </ActionPanel.Submenu>
        ) : null}
        <Action
          title={showTaskTitle()}
          icon={Icon.ArrowNe}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => open(taskUrl)}
        />
      </ActionPanel.Section>

      <ActionPanel.Section>
        <ActionPanel.Submenu
          title={task.waiting ? "Change Follow-Up" : "Schedule"}
          icon={Icon.Calendar}
          shortcut={SCHEDULE_SHORTCUT}
        >
          <Action
            {...scheduleItems.today}
            shortcut={TODAY_SHORTCUT}
            onAction={() => schedule(relativeDay(0), "Scheduled for Today")}
          />
          <Action {...scheduleItems.tomorrow} onAction={() => schedule(relativeDay(1), "Scheduled for Tomorrow")} />
          <Action {...scheduleItems.nextWeek} onAction={() => schedule(nextMonday(), "Scheduled for Next Week")} />
          <Action.PickDate
            title="Date…"
            type={Action.PickDate.Type.Date}
            onChange={(date) => date && schedule(date, "Scheduled task")}
          />
          {task.waiting ? (
            <Action
              title="No Follow-Up Date"
              icon={Icon.Hourglass}
              onAction={() => schedule(null, "Removed follow-up date")}
            />
          ) : (
            <Action
              {...scheduleItems.anytime}
              shortcut={ANYTIME_SHORTCUT}
              onAction={() => schedule(null, "Moved to Anytime")}
            />
          )}
        </ActionPanel.Submenu>
        <ActionPanel.Submenu
          title="Move to"
          icon={Icon.ArrowRight}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "m" },
            Windows: { modifiers: ["ctrl", "shift"], key: "m" },
          }}
        >
          {destinations.map((d) => (
            <Action
              key={d.relativePath}
              title={d.title}
              icon={d.icon}
              onAction={async () => {
                optimistic((t) => ({
                  ...t,
                  relativePath: d.relativePath,
                  note: d.title,
                  inProject: d.relativePath !== settings.inboxNotePath,
                  line: -1,
                }));
                // Create a missing Inbox before the undo snapshot is taken. On failure, moveTask reports it.
                await ensureNote(root.path, d.relativePath).catch(() => undefined);
                return after(
                  await run(
                    () => moveTask(root.path, task, d.relativePath, settings.heading, settings.position),
                    `Moved to ${d.title}`
                  )
                );
              }}
            />
          ))}
        </ActionPanel.Submenu>
        <Action.Push
          title="Edit Task"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<EditTaskForm task={task} root={root} onSaved={reload} patch={ctx.patch} />}
        />
        {undo ? (
          <Action
            title={`Undo ${undo.label.split(":")[0]}`}
            icon={Icon.Undo}
            shortcut={UNDO_SHORTCUT}
            onAction={() => undoAndReload(reload)}
          />
        ) : null}
        <Action.PickDate
          title="Set Deadline"
          type={Action.PickDate.Type.Date}
          icon={Icon.Flag}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "d" },
            Windows: { modifiers: ["ctrl", "shift"], key: "d" },
          }}
          onChange={(date) =>
            editLine((l) => lineEdits.setDate(l, "due", date), date ? "Set deadline" : "Removed deadline")
          }
        />
        <ActionPanel.Submenu
          title="Set Priority"
          icon={task.priority ? priorityItems[task.priority].icon : Icon.Exclamationmark}
          shortcut={PRIORITY_SHORTCUT}
        >
          {priorityList.map((p) => (
            <Action
              key={p.value}
              title={task.priority === p.value ? `${p.title} (Current)` : p.title}
              icon={p.icon}
              onAction={() => editLine((l) => lineEdits.setPriority(l, p.value), `${p.title} priority`)}
            />
          ))}
          {task.priority ? (
            <Action
              title="No Priority"
              icon={Icon.Minus}
              onAction={() => editLine((l) => lineEdits.setPriority(l, null), "Removed priority")}
            />
          ) : null}
        </ActionPanel.Submenu>
        {task.due ? (
          <Action
            title="Remove Deadline"
            icon={Icon.XMarkCircle}
            onAction={() => editLine((l) => lineEdits.setDate(l, "due", null), "Removed deadline")}
          />
        ) : null}
        <Action
          title="Delete"
          icon={{ source: Icon.Trash, tintColor: Color.Red }}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={async () => {
            const confirmed = await confirmAlert({
              title: "Delete Task",
              message: `Delete "${displayTitle(task)}" and its sub-items from ${task.note}?`,
              icon: { source: Icon.Trash, tintColor: Color.Red },
              primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
            });
            if (!confirmed) return;
            optimistic(() => null);
            await after(await run(() => deleteTask(root.path, task), "Deleted task"));
          }}
        />
      </ActionPanel.Section>

      {urls.length > 0 ? (
        <ActionPanel.Section>
          <Action.OpenInBrowser
            title={urls.length === 1 ? "Open URL from Notes" : `Open ${urls.length} URLs from Notes`}
            url={urls[0]}
            shortcut={Keyboard.Shortcut.Common.OpenWith}
            onOpen={() => urls.slice(1).forEach((u) => open(u))}
          />
          <Action.CopyToClipboard title="Copy URL from Notes" content={urls.join("\n")} />
        </ActionPanel.Section>
      ) : null}

      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Task"
          content={taskMarkdown(task)}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action.CopyToClipboard
          title="Copy Formatted Task Link"
          content={{ html: `<a href="${taskUrl}" title="${task.title}">${task.title}</a>`, text: task.title }}
          shortcut={Keyboard.Shortcut.Common.CopyPath}
        />
        <Action.CopyToClipboard title="Copy Task URL" content={taskUrl} />
        <Action.CopyToClipboard
          title="Copy Task Title"
          content={task.title}
          shortcut={Keyboard.Shortcut.Common.CopyName}
        />
        {notes ? <Action.CopyToClipboard title="Copy Task Notes" content={notes} /> : null}
      </ActionPanel.Section>

      <ActionPanel.Section title={task.note}>
        <Action
          title={openNoteTitle(task.note)}
          icon={Icon.Document}
          onAction={() => open(openNoteUrl(root, task.relativePath))}
        />
        <Action.CopyToClipboard title="Copy Note Link" content={`[[${task.note}]]`} />
      </ActionPanel.Section>

      <ActionPanel.Section>
        <SearchAllTasksAction searchText={ctx.searchText} />
        <AddTaskAction text={ctx.searchText} project={ctx.project} />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={reload}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
