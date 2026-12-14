import {
  Action,
  ActionPanel,
  Icon,
  Widget,
  openExtensionPreferences,
} from "@raycast/api";
import { AuthenticationError } from "../client";
import { describe, useDownloads } from "../downloads-api";
import { percentage, speed, transferSize } from "../display";
import { showCommand } from "../launch";

export default function Transfers() {
  const { data, error, isLoading, revalidate } = useDownloads();
  const tasks = error
    ? []
    : data?.filter((item) => item.status !== "done").slice(0, 12);
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Manage Downloads"
            icon={Icon.List}
            onAction={() => showCommand("downloads")}
          />
          <Action
            title="Add Download"
            icon={Icon.Plus}
            onAction={() => showCommand("add-download")}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
          <Action
            title="Configure Gopeed"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Gopeed Unavailable" : "No Active Downloads"}
        subtitle={
          error instanceof AuthenticationError
            ? "Check your API token."
            : error
              ? "Check Gopeed settings."
              : "Open the queue or add a link."
        }
      />
      {tasks?.map((task) => {
        const info = describe(task.status);
        const label = task.status === "running" ? speed(task) : info.title;
        const text =
          [percentage(task), label].filter(Boolean).join(" · ") || info.title;
        return (
          <Widget.List.Item
            key={task.id}
            id={task.id}
            title={task.name}
            icon={{ source: info.icon, tintColor: info.color }}
            accessories={[{ text, tooltip: transferSize(task) }]}
            actions={
              <ActionPanel>
                <Action
                  title="View Download"
                  icon={Icon.Download}
                  onAction={() => showCommand("downloads", task.id)}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
