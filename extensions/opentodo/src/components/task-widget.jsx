import {
  Action,
  ActionPanel,
  Icon,
  Color,
  Widget,
  openExtensionPreferences,
} from "@raycast/api";
import { useEffect } from "react";
import { ConnectionActions, ask, browse } from "./actions";
import { message, useTasks } from "../runtime";
import { dateAccessory, dueLabel, taskRows } from "../tasks";
import { localDate } from "../dates";
import { priorityIcon, priorityNames } from "./task-style";
import { SetupError, taskURL } from "../client";

// Raycast 2.15 supplies Widget at runtime. Its public npm package omits the beta types.
/** @param {{ filter: "due" | "inbox" }} props */
export default function TaskWidget({ filter }) {
  const { data, error, isLoading, revalidate } = useTasks();
  const today = localDate();
  const setup = error instanceof SetupError;
  useEffect(() => {
    const timer = setInterval(revalidate, 5 * 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const rows =
    data && !error
      ? taskRows(data.tasks, data.projects, filter, today).slice(0, 12)
      : [];
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {setup ? (
            <Action
              title="Open Extension Settings"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          ) : (
            error && <ConnectionActions />
          )}
          <Action
            title={filter === "due" ? "Browse Due Tasks" : "Browse Inbox Tasks"}
            icon={Icon.List}
            onAction={() => browse(filter)}
          />
          <Action
            title="Refresh Tasks"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
          {!error && (
            <Action
              title="Ask AI About This View"
              icon={Icon.Stars}
              onAction={() => ask(filter)}
            />
          )}
          {!error && <ConnectionActions />}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          setup
            ? "Set up OpenTodo"
            : error
              ? "OpenTodo unavailable"
              : filter === "due"
                ? "Nothing due"
                : "Inbox is clear"
        }
        subtitle={
          setup ? "Open extension settings" : error ? message(error) : undefined
        }
      />
      {data &&
        rows.map((row) => {
          const { task, title, due, priority, projectName } = row;
          const label = dateAccessory(
            row,
            due?.date === today && (filter === "due" || Boolean(due?.time)),
            today,
          );
          return (
            <Widget.List.Item
              key={task.id}
              id={task.id}
              title={title}
              icon={{
                value:
                  priority < 4
                    ? priorityIcon(priority)
                    : filter === "inbox"
                      ? { source: Icon.Tray, tintColor: Color.Blue }
                      : {
                          source: Icon.Clock,
                          tintColor:
                            due && due.date < today ? Color.Red : Color.Orange,
                        },
                tooltip: [
                  title,
                  projectName,
                  "P" + priority + " · " + priorityNames[priority - 1],
                  dueLabel(due, today),
                ]
                  .filter(Boolean)
                  .join(" · "),
              }}
              accessories={
                label
                  ? [
                      {
                        text: {
                          value: label,
                          color:
                            due && due.date < today ? Color.Red : undefined,
                        },
                        tooltip: dueLabel(due, today),
                      },
                    ]
                  : []
              }
              actions={
                <ActionPanel>
                  <Action
                    title="Show Task Details"
                    icon={Icon.Sidebar}
                    onAction={() => browse(filter, task.id)}
                  />
                  <Action
                    title="Ask AI About Task"
                    icon={Icon.Stars}
                    onAction={() => ask(filter, task.id)}
                  />
                  <Action.OpenInBrowser
                    title="Open Task in OpenTodo"
                    url={taskURL(data.origin, task.id)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.List>
  );
}
