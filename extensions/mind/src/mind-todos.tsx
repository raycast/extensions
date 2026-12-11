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
import { showFailureToast, usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { baseUrl, listOpenTodos, Todo, transitionTodo } from "./api";

const PRIORITY_ORDER: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };

const PRIORITY_COLOR: Record<string, Color> = {
  urgent: Color.Red,
  high: Color.Orange,
  medium: Color.Yellow,
  low: Color.Blue,
};

function statusIcon(todo: Todo) {
  return todo.status === "in_progress"
    ? { source: Icon.CircleProgress50, tintColor: Color.Blue }
    : { source: Icon.Circle, tintColor: Color.SecondaryText };
}

function todoMarkdown(todo: Todo): string {
  const parts = [`## ${todo.title}`];
  if (todo.description) parts.push("", todo.description);
  if (todo.notes) parts.push("", "### Notes", "", todo.notes);
  return parts.join("\n");
}

export default function Command() {
  const [showDetail, setShowDetail] = useState(false);
  const { data, isLoading, error, mutate, revalidate } = usePromise(listOpenTodos, [], {
    failureToastOptions: { title: "Could not load MIND to-dos" },
  });

  const grouped = useMemo(() => {
    const todos = [...(data ?? [])].sort((a, b) => {
      const pa = PRIORITY_ORDER[a.priority ?? "none"] ?? 4;
      const pb = PRIORITY_ORDER[b.priority ?? "none"] ?? 4;
      if (pa !== pb) return pa - pb;
      return (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
    });
    const map = new Map<string, Todo[]>();
    for (const t of todos) {
      const key = t.project_title || "No Project";
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    return [...map.entries()];
  }, [data]);

  async function move(todo: Todo, verb: "start" | "complete") {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: verb === "start" ? "Starting to-do..." : "Completing to-do...",
    });
    try {
      await mutate(transitionTodo(todo.todo_id, verb), {
        optimisticUpdate(current) {
          if (!current) return [];
          return verb === "complete"
            ? current.filter((t) => t.todo_id !== todo.todo_id)
            : current.map((t) => (t.todo_id === todo.todo_id ? { ...t, status: "in_progress" } : t));
        },
      });
      toast.style = Toast.Style.Success;
      toast.title = verb === "start" ? "Started" : "Completed";
      toast.message = todo.title;
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: `Could not ${verb} to-do` });
    }
  }

  return (
    <List isLoading={isLoading} isShowingDetail={showDetail} searchBarPlaceholder="Filter open to-dos...">
      {!isLoading && error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not load MIND to-dos"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}
      {!isLoading && !error && grouped.length === 0 ? (
        <List.EmptyView icon={Icon.CheckCircle} title="No open to-dos" description="Everything in MIND is done." />
      ) : null}
      {grouped.map(([project, todos]) => (
        <List.Section key={project} title={project} subtitle={String(todos.length)}>
          {todos.map((todo) => (
            <List.Item
              key={todo.todo_id}
              icon={statusIcon(todo)}
              title={todo.title}
              keywords={[project, todo.priority ?? ""].filter(Boolean)}
              detail={<List.Item.Detail markdown={todoMarkdown(todo)} />}
              accessories={[
                ...(todo.status === "in_progress" ? [{ tag: { value: "In Progress", color: Color.Blue } }] : []),
                ...(todo.priority && todo.priority !== "none"
                  ? [{ tag: { value: todo.priority, color: PRIORITY_COLOR[todo.priority] ?? Color.SecondaryText } }]
                  : []),
                ...(todo.due_date ? [{ date: new Date(todo.due_date), tooltip: `Due ${todo.due_date}` }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action title="Complete" icon={Icon.CheckCircle} onAction={() => move(todo, "complete")} />
                  {todo.status !== "in_progress" ? (
                    <Action title="Start" icon={Icon.Play} onAction={() => move(todo, "start")} />
                  ) : null}
                  <Action
                    title={showDetail ? "Hide Details" : "Show Details"}
                    icon={Icon.Sidebar}
                    shortcut={{
                      macOS: { modifiers: ["cmd"], key: "d" },
                      Windows: { modifiers: ["ctrl"], key: "d" },
                    }}
                    onAction={() => setShowDetail((v) => !v)}
                  />
                  <Action.CopyToClipboard title="Copy Title" content={todo.title} />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                  <Action.OpenInBrowser title="Open MIND" url={baseUrl()} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
