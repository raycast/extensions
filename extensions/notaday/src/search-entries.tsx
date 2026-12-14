import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Image,
  List,
  Toast,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useState } from "react";
import {
  API_BASE_URL,
  ApiError,
  Entry,
  MissingApiToken,
  PERSONAL_SPACE,
  Space,
  apiHeaders,
  getApiToken,
  inSpace,
  parseEntriesResponse,
} from "./api";
import { EntryForm } from "./entry-form";
import { useSpaces } from "./hooks";

const ALL_SPACES = "all";

export default function Command() {
  const apiToken = getApiToken();

  if (!apiToken) {
    return <MissingApiToken />;
  }

  return <EntriesList apiToken={apiToken} />;
}

function EntriesList({ apiToken }: { apiToken: string }) {
  const { push } = useNavigation();
  const [spaceFilter, setSpaceFilter] = useState(ALL_SPACES);
  const { data: spaces = [] } = useSpaces(apiToken);
  const {
    data = [],
    error,
    isLoading,
    revalidate,
  } = useFetch<Entry[], Entry[]>(`${API_BASE_URL}/entries?completed=false`, {
    headers: apiHeaders(apiToken),
    parseResponse: parseEntriesResponse,
    initialData: [],
    keepPreviousData: true,
    onError(error) {
      if (error instanceof ApiError && error.status === 401) {
        return;
      }

      showToast({
        style: Toast.Style.Failure,
        title: "Could not load entries",
        message: error instanceof Error ? error.message : undefined,
      });
    },
  });

  if (error instanceof ApiError && error.status === 401) {
    return (
      <Detail
        markdown="## Notaday rejected the API token\n\nOpen the extension preferences and paste a valid token."
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
    );
  }

  const editableEntries = data.filter(
    (entry) =>
      entry.type !== "journal" &&
      !entry.completed &&
      entry.timeClass !== "completed" &&
      (spaceFilter === ALL_SPACES || inSpace(entry, spaceFilter)),
  );
  const sortedEntries = [...editableEntries].sort((entryA, entryB) => Number(entryA.backlog) - Number(entryB.backlog));

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search open entries"
      searchBarAccessory={
        spaces.length > 0 ? (
          <List.Dropdown tooltip="Filter by Space" value={spaceFilter} onChange={setSpaceFilter}>
            <List.Dropdown.Item value={ALL_SPACES} title="All Spaces" icon={Icon.AppWindowGrid2x2} />
            <List.Dropdown.Item value={PERSONAL_SPACE} title="Personal" icon={Icon.Person} />
            {spaces.map((space) => (
              <List.Dropdown.Item
                key={space.id}
                value={space.id}
                title={space.name}
                icon={{ source: Icon.Layers, tintColor: space.color }}
              />
            ))}
          </List.Dropdown>
        ) : null
      }
    >
      <List.EmptyView
        icon={Icon.CheckCircle}
        title={error ? "Could Not Load Entries" : "No Open Entries"}
        description={error ? error.message : "There are no current open tasks or routines in Notaday."}
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />

      {sortedEntries.map((entry) => {
        const accessories = accessoriesForEntry(entry, spaces);
        return (
          <List.Item
            key={entry.id}
            icon={{ value: iconForEntry(entry), tooltip: titleCase(entry.type) }}
            title={entry.title}
            // A long row cuts off its details, which matter more than the description.
            subtitle={accessories.length > 3 ? undefined : entry.description}
            accessories={accessories}
            actions={
              <ActionPanel>
                <Action
                  title="Edit Entry"
                  icon={Icon.Pencil}
                  onAction={() => {
                    push(<EntryForm apiToken={apiToken} entry={entry} mode="edit" onSaved={revalidate} />);
                  }}
                />
                <Action.CopyToClipboard title="Copy Title" content={entry.title} />
                {entry.description ? (
                  <Action.CopyToClipboard title="Copy Description" content={entry.description} />
                ) : null}
                <Action.CopyToClipboard title="Copy Entry ID" content={entry.id} />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function iconForEntry(entry: Entry) {
  switch (entry.type) {
    case "journal":
      return { source: Icon.Book, tintColor: Color.Blue };
    case "routine":
      return { source: Icon.Repeat, tintColor: Color.Purple };
    case "task":
      return {
        source: entry.timeClass === "due" ? Icon.Clock : Icon.Circle,
        tintColor: entry.timeClass === "due" ? Color.Red : Color.Green,
      };
  }
}

function accessoriesForEntry(entry: Entry, spaces: Space[]): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  const space = spaces.find((item) => item.id === entry.workspaceId);

  if (space) {
    accessories.push({ tag: { value: space.name, color: space.color }, tooltip: "Space" });

    const assignee = space.members.find((member) => member.userId === entry.assigneeId);
    if (assignee) {
      accessories.push({
        icon: assignee.picture ? { source: assignee.picture, mask: Image.Mask.Circle } : Icon.Person,
        tooltip: `Assigned to ${assignee.name}`,
      });
    }
  }

  if (entry.estimatedDuration) {
    accessories.push({ icon: Icon.Stopwatch, text: formatDuration(entry.estimatedDuration), tooltip: "Duration" });
  }

  if (entry.type === "routine" && entry.intervalDays && entry.intervalDays > 1) {
    accessories.push({
      icon: Icon.Repeat,
      text: `${entry.intervalDays}d`,
      tooltip: `Every ${entry.intervalDays} days`,
    });
  }

  if (entry.backlog) {
    accessories.push({ text: "Backlog", tooltip: "Backlog Entry" });
  }

  if (entry.dueDate) {
    accessories.push({ date: new Date(entry.dueDate), tooltip: "Due Date" });
  }

  if (entry.tagIds.length > 0) {
    accessories.push({ icon: Icon.Tag, text: String(entry.tagIds.length), tooltip: "Tags" });
  }

  return accessories;
}

function formatDuration(minutes: number) {
  if (minutes < 60) {
    return `${minutes} min`;
  }

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function titleCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
