import { Action, ActionPanel, Clipboard, Color, Icon, Image, Keyboard, List, showHUD } from "@raycast/api";
import { useState } from "react";
import { DroppyGate } from "./components/DroppyGate";
import { failedWithoutData, LoadFailure } from "./components/LoadFailure";
import { asDroppyError, openDroppy, openDroppyLink, tool } from "./lib/droppy";
import { withToast } from "./lib/feedback";
import { useDroppyTool } from "./lib/hooks";
import { formatFullDate, isSameDay, parseDate, plural, relativeTime } from "./lib/format";
import { DroppyIcon, Muted, tinted } from "./lib/theme";

type ToDo = {
  id: string;
  title: string;
  completed: boolean;
  priority: "none" | "medium" | "high";
  due: string | null;
  due_has_time: boolean | null;
  source: "droppy" | "reminders" | "meeting" | "calendar" | "things3";
  list: string | null;
  created: string | null;
  completed_at: string | null;
};

type ToDoPage = { total: number; todos: ToDo[] };

type SectionName = "Overdue" | "Today" | "Upcoming" | "No Date" | "Completed";
const SECTION_ORDER: SectionName[] = ["Overdue", "Today", "Upcoming", "No Date", "Completed"];

/** The Calendar droplet holds Droppy's to-dos; its Store id is `todo`. */
const TODO_DROPLET_ID = "todo";

const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** Droppy refuses with this text, or the tool is gone, when the Calendar droplet is off. */
function isDropletOff(error: unknown): boolean {
  if (!error) return false;
  const droppyError = asDroppyError(error);
  return droppyError.kind === "unavailable" || /droplet is off/i.test(droppyError.message);
}

function isOverdue(todo: ToDo, now: Date): boolean {
  const due = parseDate(todo.due);
  if (!due || todo.completed) return false;
  if (todo.due_has_time) return due.getTime() < now.getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return due.getTime() < today.getTime();
}

function sectionOf(todo: ToDo, now: Date): SectionName {
  if (todo.completed) return "Completed";
  const due = parseDate(todo.due);
  if (!due) return "No Date";
  if (isOverdue(todo, now)) return "Overdue";
  if (isSameDay(due, now)) return "Today";
  return "Upcoming";
}

function dueLabel(todo: ToDo, now: Date): string {
  const due = parseDate(todo.due);
  if (!due) return "";
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const day = isSameDay(due, now) ? "Today" : isSameDay(due, tomorrow) ? "Tomorrow" : dayFormat.format(due);
  if (!todo.due_has_time) return isSameDay(due, now) ? "Today" : day;
  return isSameDay(due, now) ? timeFormat.format(due) : `${day}, ${timeFormat.format(due)}`;
}

function dueTooltip(todo: ToDo, now: Date): string {
  const due = parseDate(todo.due);
  if (!due) return "";
  const when = todo.due_has_time ? formatFullDate(due) : dayFormat.format(due);
  return isOverdue(todo, now) ? `Overdue: was due ${when}` : `Due ${when}`;
}

function todoIcon(todo: ToDo): Image.ImageLike {
  if (todo.completed) return { source: Icon.CheckCircle, tintColor: Color.Green };
  return tinted(Icon.Circle);
}

const SOURCE_NAMES: Record<ToDo["source"], string> = {
  droppy: "Droppy",
  reminders: "Reminders",
  meeting: "Meeting",
  calendar: "Calendar",
  things3: "Things",
};

function accessories(todo: ToDo, now: Date): List.Item.Accessory[] {
  const result: List.Item.Accessory[] = [];
  if (todo.priority === "high") {
    result.push({ tag: { value: "High", color: Color.Orange }, tooltip: "High priority" });
  } else if (todo.priority === "medium") {
    result.push({ tag: { value: "Medium", color: Color.Yellow }, tooltip: "Medium priority" });
  }
  if (todo.list) {
    result.push({
      tag: { value: todo.list, color: Muted },
      tooltip: `List: ${todo.list} (${SOURCE_NAMES[todo.source]})`,
    });
  }
  if (todo.completed) {
    const done = parseDate(todo.completed_at);
    if (done) result.push({ text: relativeTime(done, now), tooltip: `Completed ${formatFullDate(done)}` });
  } else if (todo.due) {
    const overdue = isOverdue(todo, now);
    result.push({
      icon: { source: Icon.Calendar, tintColor: overdue ? Color.Red : Muted },
      text: { value: dueLabel(todo, now), color: overdue ? Color.Red : undefined },
      tooltip: dueTooltip(todo, now),
    });
  }
  return result;
}

export default function Command() {
  return (
    <DroppyGate scopes={["calendar"]} kind="list">
      <ToDoList />
    </DroppyGate>
  );
}

function ToDoList() {
  const [searchText, setSearchText] = useState("");
  const { data, isLoading, error, revalidate, mutate } = useDroppyTool<ToDoPage>(
    "todos_list",
    { include_completed: true, limit: 200 },
    { quiet: true },
  );

  const dropletOff = isDropletOff(error) && !data?.todos?.length;
  // Any other failed read with nothing cached shows the failure, never "No To-Dos Yet".
  const failed = !dropletOff && failedWithoutData(error, data !== undefined);
  const now = new Date();
  const query = searchText.trim();
  const needle = query.toLowerCase();
  const todos = (data?.todos ?? []).filter(
    (todo) => !needle || todo.title.toLowerCase().includes(needle) || (todo.list ?? "").toLowerCase().includes(needle),
  );

  const grouped = new Map<SectionName, ToDo[]>();
  for (const todo of todos) {
    const section = sectionOf(todo, now);
    grouped.set(section, [...(grouped.get(section) ?? []), todo]);
  }
  // Soonest first inside the dated sections; Droppy's own order otherwise.
  for (const name of ["Overdue", "Today", "Upcoming"] as SectionName[]) {
    grouped.get(name)?.sort((a, b) => (parseDate(a.due)?.getTime() ?? 0) - (parseDate(b.due)?.getTime() ?? 0));
  }

  async function createToDo(title: string) {
    const trimmed = title.trim();
    if (!trimmed) return;
    const created = await withToast({ working: "Adding To-Do", done: `Added “${trimmed}”` }, () =>
      tool<ToDo>("todo_create", { title: trimmed }),
    );
    if (created) {
      setSearchText("");
      revalidate();
    }
  }

  async function setCompleted(todo: ToDo, completed: boolean) {
    await withToast(
      { working: completed ? "Completing To-Do" : "Reopening To-Do", done: completed ? "Completed" : "Reopened" },
      () =>
        mutate(tool<ToDo>("todo_set_completed", { id: todo.id, completed }), {
          optimisticUpdate: (page) =>
            page && {
              ...page,
              todos: page.todos.map((item) =>
                item.id === todo.id
                  ? { ...item, completed, completed_at: completed ? new Date().toISOString() : null }
                  : item,
              ),
            },
        }),
    );
  }

  async function deleteToDo(todo: ToDo) {
    await withToast({ working: "Deleting To-Do", done: "Deleted To-Do", asksInDroppy: true }, () =>
      mutate(tool("todo_delete", { id: todo.id }), {
        optimisticUpdate: (page) =>
          page && { ...page, total: page.total - 1, todos: page.todos.filter((item) => item.id !== todo.id) },
      }),
    );
  }

  // Raycast binds Return and Command-Return to an action panel's first two
  // actions, so an action in those slots takes no shortcut of its own.
  const refresh = (slot: "primary" | "later") => (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={slot === "later" ? Keyboard.Shortcut.Common.Refresh : undefined}
      onAction={() => revalidate()}
    />
  );
  const openDroplet = (slot: "primary" | "later") => (
    <Action
      title="Open Calendar Droplet"
      icon={DroppyIcon}
      shortcut={slot === "later" ? Keyboard.Shortcut.Common.Open : undefined}
      onAction={() => openDroppyLink(`store/${TODO_DROPLET_ID}`).catch(() => openDroppy())}
    />
  );

  // Cmd+N creates what is typed in the search bar, from any row.
  const createAction = query ? (
    <Action
      title={`Create To-Do “${query}”`}
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => createToDo(query)}
    />
  ) : null;

  if (dropletOff) {
    return (
      <List searchBarPlaceholder="Search to-dos">
        <List.EmptyView
          icon={DroppyIcon}
          title="Turn On the Calendar Droplet"
          description="Droppy keeps your to-dos in its Calendar droplet. Turn it on, then come back here."
          actions={
            <ActionPanel>
              {openDroplet("primary")}
              {refresh("primary")}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const hasAny = (data?.todos.length ?? 0) > 0;

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search or create a to-do"
    >
      {query ? (
        <List.Section title="New">
          <List.Item
            id="create"
            title={`Create To-Do “${query}”`}
            icon={tinted(Icon.PlusCircle)}
            actions={
              <ActionPanel>
                <Action title="Create To-Do" icon={Icon.Plus} onAction={() => createToDo(query)} />
                {refresh("primary")}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
      {SECTION_ORDER.map((name) => {
        const items = grouped.get(name);
        if (!items?.length) return null;
        return (
          <List.Section key={name} title={name} subtitle={plural(items.length, "to-do")}>
            {items.map((todo) => (
              <List.Item
                key={todo.id}
                id={todo.id}
                title={todo.title}
                icon={todoIcon(todo)}
                keywords={todo.list ? [todo.list] : undefined}
                accessories={accessories(todo, now)}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      {todo.source === "calendar" ? null : todo.completed ? (
                        <Action title="Reopen To-Do" icon={Icon.Circle} onAction={() => setCompleted(todo, false)} />
                      ) : (
                        <Action
                          title="Complete To-Do"
                          icon={Icon.CheckCircle}
                          onAction={() => setCompleted(todo, true)}
                        />
                      )}
                      <Action
                        title="Copy Title"
                        icon={Icon.Clipboard}
                        onAction={async () => {
                          await Clipboard.copy(todo.title);
                          await showHUD("Copied to-do title");
                        }}
                      />
                      {/* Calendar events cannot be completed here, so the droplet takes the second slot. */}
                      {todo.source === "calendar" ? openDroplet("primary") : null}
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      {createAction}
                      {refresh("later")}
                      {todo.source === "calendar" ? null : openDroplet("later")}
                    </ActionPanel.Section>
                    {todo.source === "calendar" ? null : (
                      <ActionPanel.Section>
                        <Action
                          title="Delete To-Do"
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          shortcut={Keyboard.Shortcut.Common.Remove}
                          onAction={() => deleteToDo(todo)}
                        />
                      </ActionPanel.Section>
                    )}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        );
      })}
      {failed ? (
        <LoadFailure error={error} onRetry={revalidate} title="Couldn't Load Your To-Dos" />
      ) : !query && !hasAny ? (
        <List.EmptyView
          icon={DroppyIcon}
          title="No To-Dos Yet"
          description="Type what you need to do, then press Return to add it to Droppy."
          actions={<ActionPanel>{refresh("primary")}</ActionPanel>}
        />
      ) : (
        <List.EmptyView
          icon={tinted(Icon.MagnifyingGlass)}
          title="No Matching To-Dos"
          description="Press Return to create it as a new to-do."
        />
      )}
    </List>
  );
}
