import { Action, ActionPanel, Color, Icon, Keyboard, List, Toast } from "@raycast/api";
import { useState } from "react";
import { ListEmpty } from "./components/list-empty";
import { MAX_TODOS, api, dashboardLink } from "./lib/api";
import { confirm, withToast } from "./lib/feedback";
import { severityColor } from "./lib/format";
import { useScoped } from "./lib/hooks";
import { poll } from "./lib/poll";
import type { Todo } from "./lib/types";

type Status = Todo["status"];

function fixMessage(todo: Todo): string {
  const { changes, downtime, duration } = todo.fix_confirm ?? {};
  return (
    [changes, downtime && `Downtime: ${downtime}`, duration && `Duration: ${duration}`].filter(Boolean).join("\n") ||
    "xCloud applies the fix right away."
  );
}

export default function ViewTodos() {
  const [status, setStatus] = useState<Status>("pending");
  const { data, isLoading, error, revalidate, team } = useScoped(`todos:${status}`, () => api.todos(status));

  const run = async (todo: Todo, action: string, done: string, body?: { target?: string; duration?: string }) => {
    await withToast({ loading: "Updating to-do…", failure: "Could not update the to-do" }, async () => {
      await api.todoAction(todo.key, action, body);
      return { title: done, message: todo.title };
    });
    revalidate();
  };

  const fix = async (todo: Todo, action: "fix" | "fix_all", target?: { ref: string; name?: string }) => {
    const title = target?.name ? `Fix ${target.name}?` : "Fix everything in this to-do?";
    if (!(await confirm(title, fixMessage(todo), "Fix"))) return;
    await withToast({ loading: "Fixing…", failure: "Could not start the fix" }, async (toast) => {
      await api.todoAction(todo.key, action, target ? { target: target.ref } : undefined);
      toast.message = todo.title;
      revalidate();
      const result = await poll(
        () => api.todoStatus(todo.key, target?.ref),
        (value) => value.is_terminal,
        { timeoutMs: 10 * 60_000 },
      );
      revalidate();
      if (!result) return { title: "Fix started", message: "See To-Dos in xCloud for the result" };
      const { failed = 0, fixed = 0 } = result.target_counts;
      if (failed > 0) {
        return { title: "Could not fix everything", message: todo.title, style: Toast.Style.Failure };
      }
      return { title: fixed > 0 ? "Fixed" : "Fix finished", message: todo.title };
    });
  };

  const row = (todo: Todo) => {
    const link = dashboardLink(todo.cta?.url);
    const guide = dashboardLink(todo.doc_url);
    const can = (action: string) => todo.actions.includes(action);
    const fixable = can("fix") ? (todo.targets ?? []).filter((target) => target.can_fix && target.ref) : [];
    return (
      <List.Item
        key={todo.key}
        icon={{ source: todo.needs_attention ? Icon.Circle : Icon.Megaphone, tintColor: severityColor(todo.severity) }}
        title={{ value: todo.title, tooltip: todo.description }}
        subtitle={todo.resource?.name}
        accessories={[
          ...((todo.target_counts?.total ?? 0) > 1 ? [{ text: `${todo.target_counts?.total} affected` }] : []),
          ...(todo.severity === "critical" ? [{ tag: { value: "Critical", color: Color.Red } }] : []),
        ]}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action.OpenInBrowser
                title={link ? todo.cta?.label || "Open in xCloud" : "Open To-Dos in xCloud"}
                url={link ?? dashboardLink("/dashboard") ?? ""}
              />
              {fixable.length > 0 && (
                <ActionPanel.Submenu
                  title="Fix…"
                  icon={Icon.Hammer}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                >
                  {can("fix_all") && fixable.length > 1 && (
                    <Action title="Fix All" icon={Icon.CheckList} onAction={() => fix(todo, "fix_all")} />
                  )}
                  {fixable.map((target) => (
                    <Action
                      key={target.ref}
                      title={target.name ?? "This Item"}
                      onAction={() => fix(todo, "fix", { ref: target.ref as string, name: target.name })}
                    />
                  ))}
                </ActionPanel.Submenu>
              )}
              {guide && <Action.OpenInBrowser title="Read the Guide" icon={Icon.Book} url={guide} />}
            </ActionPanel.Section>
            <ActionPanel.Section>
              {can("mark_done") && (
                <Action
                  title="Mark as Done"
                  icon={Icon.CheckCircle}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
                  onAction={() => run(todo, "mark_done", "Marked as done")}
                />
              )}
              {can("snooze") && (
                <ActionPanel.Submenu
                  title="Snooze…"
                  icon={Icon.AlarmRinging}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "z" }}
                >
                  <Action
                    title="For One Day"
                    onAction={() => run(todo, "snooze", "Snoozed for a day", { duration: "1d" })}
                  />
                  <Action
                    title="For One Week"
                    onAction={() => run(todo, "snooze", "Snoozed for a week", { duration: "1w" })}
                  />
                </ActionPanel.Submenu>
              )}
              {can("ignore") && (
                <Action title="Ignore" icon={Icon.EyeDisabled} onAction={() => run(todo, "ignore", "Ignored")} />
              )}
              {can("restore") && (
                <Action title="Restore" icon={Icon.Undo} onAction={() => run(todo, "restore", "Restored")} />
              )}
            </ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
    );
  };

  const items = data?.items ?? [];
  const more = items.length >= MAX_TODOS ? `First ${MAX_TODOS}, see the rest in xCloud` : undefined;
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter to-dos"
      searchBarAccessory={
        <List.Dropdown tooltip="Status" onChange={(value) => setStatus(value as Status)}>
          <List.Dropdown.Item title="Open" value="pending" />
          <List.Dropdown.Item title="Snoozed" value="snoozed" />
          <List.Dropdown.Item title="Ignored" value="ignored" />
        </List.Dropdown>
      }
    >
      <ListEmpty error={error} isLoading={isLoading} title="Nothing to Do" icon={Icon.CheckCircle} />
      <List.Section title="Needs Attention" subtitle={[team?.name, more].filter(Boolean).join(" · ")}>
        {items.filter((todo) => todo.needs_attention).map(row)}
      </List.Section>
      <List.Section title="News">{items.filter((todo) => !todo.needs_attention).map(row)}</List.Section>
    </List>
  );
}
