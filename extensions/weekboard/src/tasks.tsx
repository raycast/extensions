import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import {
  addDays,
  type Area,
  type CarryMode,
  type DayKey,
  matchesFilter,
  planToday,
  relativeDay,
  STATUS_LABEL,
  type Task,
  TASK_STATUSES,
  type TaskStatus,
  type TaskUpdate,
  todayKey,
  toDayKey,
} from "./domain";
import { useRef, useState } from "react";
import { moveTo, taskFromLine } from "./lib/actions";
import { api, capitalise, showError, tokenKey, weekboardUrl } from "./lib/weekboard";

const STATUS_ICON: Record<TaskStatus, { source: Icon; tintColor: Color }> = {
  todo: { source: Icon.Circle, tintColor: Color.SecondaryText },
  doing: { source: Icon.CircleProgress50, tintColor: Color.Blue },
  blocked: { source: Icon.ExclamationMark, tintColor: Color.Red },
  waiting: { source: Icon.Clock, tintColor: Color.Yellow },
  done: { source: Icon.CheckCircle, tintColor: Color.Green },
  dropped: { source: Icon.MinusCircle, tintColor: Color.SecondaryText },
};

interface Loaded {
  readonly tasks: ReadonlyArray<Task>;
  readonly carryMode: CarryMode;
}

// Takes the server and the token without reading them: useCachedPromise keys its cache on the arguments, and another
// server or account must never show the tasks of the previous one.
const load: (url: string, tokenKey: string) => Promise<Loaded> = async () => {
  const [tasks, me] = await Promise.all([api((c) => c.tasks.list()), api((c) => c.me.get())]);
  return { tasks, carryMode: me.carryMode };
};

export default function Tasks() {
  const today = todayKey();
  const [search, setSearch] = useState("");
  // Read synchronously, so a stored "work" never lets personal tasks flash by on a shared screen.
  const [area, setArea] = useCachedState<"all" | Area>("area", "all");
  const [showingDetail, setShowingDetail] = useCachedState("showing-detail", false);
  const { data, error, isLoading, revalidate } = useCachedPromise(load, [weekboardUrl, tokenKey], {
    failureToastOptions: { title: "Tasks not loaded" },
  });

  const shown = (data?.tasks ?? []).filter((t) => (area === "all" || t.area === area) && matchesFilter(t, search));
  const plan = planToday(shown, today, data?.carryMode ?? "auto");
  // Dropped and older done tasks can match the search without being in any section.
  const hasRows = Object.values(plan).some((tasks) => tasks.length > 0);
  const draft = taskFromLine(search, today);

  // Every change goes through here: say what happened, offer to undo it, and reload the list. Tells whether it worked.
  const run = async (
    label: string,
    change: () => Promise<unknown>,
    undo?: () => Promise<unknown>,
  ): Promise<boolean> => {
    const toast = await showToast({ style: Toast.Style.Animated, title: label });
    let changed = false;
    try {
      await change();
      changed = true;
      toast.style = Toast.Style.Success;
      if (undo) {
        toast.primaryAction = {
          title: "Undo",
          shortcut: { modifiers: ["cmd"], key: "z" },
          onAction: () => void run(`Undone: ${label}`, undo),
        };
      }
    } catch (e) {
      await showError("Nothing changed", e);
    }
    revalidate();
    return changed;
  };

  const update = (task: Task, label: string, payload: TaskUpdate, before: Omit<TaskUpdate, "today">) => {
    const patch = (p: TaskUpdate) => api((c) => c.tasks.update({ params: { id: task.id }, payload: p }));
    return run(
      `${label}: ${task.title}`,
      () => patch(payload),
      () => patch({ ...before, today }),
    );
  };
  const setStatus = (task: Task, status: TaskStatus) =>
    update(task, STATUS_LABEL[status], { status, today }, { status: task.status, day: task.day });
  const planFor = (task: Task, day: DayKey | null) =>
    update(task, capitalise(relativeDay(day, today)), moveTo(task, day, today), { status: task.status, day: task.day });
  const switchArea = (task: Task) => {
    const next: Area = task.area === "work" ? "personal" : "work";
    return update(task, capitalise(next), { area: next, today }, { area: task.area });
  };
  const archive = (task: Task) =>
    run(
      `Archived: ${task.title}`,
      () => api((c) => c.tasks.remove({ params: { id: task.id } })),
      () => api((c) => c.archive.restoreTask({ params: { id: task.id } })),
    );
  // The lines being added, so pressing Add again before the server answers does not create the task twice.
  const adding = useRef(new Set<string>());
  const create = async () => {
    if (!draft || adding.current.has(search)) return;
    adding.current.add(search);
    try {
      const added = await run(`Added: ${draft.title}`, () =>
        api((c) => c.tasks.create({ payload: { ...draft, area: draft.area ?? (area === "all" ? undefined : area) } })),
      );
      // Keeps what was typed while the request was running.
      if (added) setSearch((current) => (current === search ? "" : current));
    } finally {
      adding.current.delete(search);
    }
  };

  const general = (
    <ActionPanel.Section>
      {draft && (
        <Action
          title={`Add “${draft.title}”`}
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={create}
        />
      )}
      <Action.OpenInBrowser title="Open Weekboard" url={weekboardUrl} shortcut={Keyboard.Shortcut.Common.Open} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel.Section>
  );

  const item = (task: Task) => (
    <List.Item
      key={task.id}
      id={task.id}
      title={task.title}
      icon={{ value: STATUS_ICON[task.status], tooltip: STATUS_LABEL[task.status] }}
      accessories={showingDetail ? undefined : accessories(task, today)}
      detail={<TaskDetail task={task} today={today} />}
      actions={
        <ActionPanel title={task.title}>
          <ActionPanel.Section>
            {task.status === "done" ? (
              <Action title="Reopen" icon={Icon.Circle} onAction={() => setStatus(task, "todo")} />
            ) : (
              <Action title="Mark as Done" icon={Icon.CheckCircle} onAction={() => setStatus(task, "done")} />
            )}
            <Action
              title={showingDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              onAction={() => setShowingDetail(!showingDetail)}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ActionPanel.Submenu
              title="Set Status"
              icon={Icon.CircleProgress50}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
            >
              {TASK_STATUSES.filter((s) => s !== task.status).map((s) => (
                <Action key={s} title={STATUS_LABEL[s]} icon={STATUS_ICON[s]} onAction={() => setStatus(task, s)} />
              ))}
            </ActionPanel.Submenu>
            {DAYS.filter(({ offset }) => task.day !== dayAt(offset, today)).map(({ title, icon, offset, shortcut }) => (
              <Action
                key={title}
                title={title}
                icon={icon}
                shortcut={shortcut}
                onAction={() => planFor(task, dayAt(offset, today))}
              />
            ))}
            <Action.PickDate
              title="Plan for a Day"
              type={Action.PickDate.Type.Date}
              shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
              onChange={(date) => void planFor(task, date ? toDayKey(date) : null)}
            />
            <Action
              title={task.area === "work" ? "Move to Personal" : "Move to Work"}
              icon={task.area === "work" ? Icon.House : Icon.Building}
              shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
              onAction={() => switchArea(task)}
            />
          </ActionPanel.Section>
          {general}
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Title" content={task.title} shortcut={Keyboard.Shortcut.Common.Copy} />
            <Action
              title="Archive"
              icon={Icon.Tray}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl"], key: "x" }}
              onAction={() => archive(task)}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );

  const section = (title: string, tasks: ReadonlyArray<Task>) => (
    <List.Section title={title} subtitle={String(tasks.length)}>
      {tasks.map(item)}
    </List.Section>
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail && hasRows}
      filtering={false}
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Filter by words, #tag, @person or !status, or type a new task"
      searchBarAccessory={
        <List.Dropdown tooltip="Area" value={area} onChange={(v) => setArea(v as "all" | Area)}>
          <List.Dropdown.Item title="Work and Personal" value="all" />
          <List.Dropdown.Item title="Work" value="work" />
          <List.Dropdown.Item title="Personal" value="personal" />
        </List.Dropdown>
      }
    >
      {data ? (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title={draft ? `Add “${draft.title}”` : "Nothing planned"}
          description={draft ? "No task matches. Press return to add it." : "Type a line to add a task."}
          actions={<ActionPanel>{general}</ActionPanel>}
        />
      ) : error && !isLoading ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Tasks not loaded"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon={Icon.CircleProgress} title="Loading tasks" />
      )}
      {section("In Progress", plan.doing)}
      {section("To Do", plan.todo)}
      {section("Waiting or Blocked", plan.parked)}
      {section("Left Over from Earlier Days", plan.leftover)}
      {section("Inbox", plan.inbox)}
      {section("Coming Up", [...plan.week, ...plan.later])}
      {section("Done Today", plan.done)}
    </List>
  );
}

const DAYS: ReadonlyArray<{ title: string; icon: Icon; offset: number | null; shortcut: Keyboard.Shortcut }> = [
  { title: "Plan for Today", icon: Icon.Sun, offset: 0, shortcut: { modifiers: ["cmd"], key: "t" } },
  { title: "Plan for Tomorrow", icon: Icon.ArrowRight, offset: 1, shortcut: { modifiers: ["cmd", "shift"], key: "t" } },
  { title: "Move to Inbox", icon: Icon.Tray, offset: null, shortcut: { modifiers: ["cmd"], key: "i" } },
];

const dayAt = (offset: number | null, today: DayKey) => (offset === null ? null : addDays(today, offset));

const accessories = (task: Task, today: DayKey): Array<List.Item.Accessory> => [
  ...task.tags.map((t) => ({ tag: t })),
  ...task.people.map((p) => ({ text: p })),
  ...(task.slip > 0 ? [{ icon: Icon.Redo, text: String(task.slip), tooltip: "Times carried over" }] : []),
  ...(task.day !== null && task.day !== today ? [{ text: capitalise(relativeDay(task.day, today)) }] : []),
  { icon: task.area === "work" ? Icon.Building : Icon.House, tooltip: capitalise(task.area) },
];

function TaskDetail({ task, today }: { readonly task: Task; readonly today: DayKey }) {
  return (
    <List.Item.Detail
      markdown={task.notes || "*No description*"}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label
            title="Status"
            text={STATUS_LABEL[task.status]}
            icon={STATUS_ICON[task.status]}
          />
          <List.Item.Detail.Metadata.Label title="Day" text={capitalise(relativeDay(task.day, today))} />
          <List.Item.Detail.Metadata.Label title="Area" text={capitalise(task.area)} />
          {task.tags.length > 0 && <List.Item.Detail.Metadata.Label title="Tags" text={task.tags.join(" ")} />}
          {task.people.length > 0 && <List.Item.Detail.Metadata.Label title="People" text={task.people.join(" ")} />}
          {task.slip > 0 && <List.Item.Detail.Metadata.Label title="Carried Over" text={String(task.slip)} />}
          {task.sourceNoteTitle && <List.Item.Detail.Metadata.Label title="From Meeting" text={task.sourceNoteTitle} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
