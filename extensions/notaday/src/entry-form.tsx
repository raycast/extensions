import { Action, ActionPanel, Color, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useState } from "react";
import {
  API_BASE_URL,
  Channel,
  Entry,
  EntryFormValues,
  PERSONAL_SPACE,
  Tag,
  apiHeaders,
  createEntry,
  inSpace,
  parseChannelsResponse,
  parseEntryResponse,
  parsePositiveInt,
  parseTagsResponse,
  toggleEntryState,
  updateEntry,
} from "./api";
import { useSpaces } from "./hooks";

export function EntryForm({
  apiToken,
  entry,
  mode,
  onSaved,
}: {
  apiToken: string;
  entry?: Entry;
  mode: "create" | "edit";
  onSaved?: () => void;
}) {
  const { pop } = useNavigation();
  const { data: latestEntry, isLoading: isLoadingEntry } = useFetch<Entry, Entry | undefined>(
    `${API_BASE_URL}/entries/${entry?.id}`,
    {
      execute: mode === "edit" && Boolean(entry),
      headers: apiHeaders(apiToken),
      parseResponse: parseEntryResponse,
      initialData: entry,
      keepPreviousData: true,
      onError(error) {
        showToast({
          style: Toast.Style.Failure,
          title: "Could not load entry",
          message: error instanceof Error ? error.message : undefined,
        });
      },
    },
  );
  const { data: channels = [], isLoading: isLoadingChannels } = useFetch<Channel[], Channel[]>(
    `${API_BASE_URL}/channels`,
    {
      headers: apiHeaders(apiToken),
      parseResponse: parseChannelsResponse,
      initialData: [],
    },
  );
  const { data: tags = [], isLoading: isLoadingTags } = useFetch<Tag[], Tag[]>(`${API_BASE_URL}/tags`, {
    headers: apiHeaders(apiToken),
    parseResponse: parseTagsResponse,
    initialData: [],
  });

  const { data: spaces = [], isLoading: isLoadingSpaces } = useSpaces(apiToken);

  const currentEntry = latestEntry ?? entry;
  const isLoading = (mode === "edit" && isLoadingEntry) || isLoadingChannels || isLoadingTags || isLoadingSpaces;

  const [type, setType] = useState<EntryFormValues["type"]>(entry?.type === "routine" ? "routine" : "task");
  const [workspaceId, setWorkspaceId] = useState(entry?.workspaceId ?? PERSONAL_SPACE);
  const [channelId, setChannelId] = useState(entry?.channelId ?? "");
  const [tagIds, setTagIds] = useState<string[]>(entry?.tagIds ?? []);
  const [assigneeId, setAssigneeId] = useState(entry?.assigneeId ?? "");
  const [durationError, setDurationError] = useState<string | undefined>();
  const [intervalError, setIntervalError] = useState<string | undefined>();

  const activeChannels = channels.filter((channel) => !channel.archived || channel.id === channelId);
  const activeTags = tags.filter((tag) => !tag.archived || tagIds.includes(tag.id));
  const spaceChannels = activeChannels.filter((channel) => inSpace(channel, workspaceId));
  const spaceTags = activeTags.filter((tag) => inSpace(tag, workspaceId));
  const selectedSpace = spaces.find((space) => space.id === workspaceId);
  // Until the lists have loaded, keep what the entry has rather than clear it.
  const selectedChannelId =
    isLoadingChannels || spaceChannels.some((channel) => channel.id === channelId) ? channelId : "";
  const selectedTagIds = isLoadingTags ? tagIds : tagIds.filter((id) => spaceTags.some((tag) => tag.id === id));
  const selectedAssigneeId =
    isLoadingSpaces || selectedSpace?.members.some((member) => member.userId === assigneeId) ? assigneeId : "";

  // Channels, tags and the assignee belong to one space, so they are dropped
  // when the entry moves to another one.
  function handleSpaceChange(nextWorkspaceId: string) {
    if (nextWorkspaceId === workspaceId) {
      return;
    }

    setWorkspaceId(nextWorkspaceId);
    setChannelId("");
    setTagIds([]);
    setAssigneeId("");
  }

  function validatePositiveInt(value: string | undefined, setError: (error: string | undefined) => void) {
    setError(value?.trim() && parsePositiveInt(value) === null ? "Enter a whole number above 0" : undefined);
  }
  const navigationTitle = mode === "edit" && currentEntry ? `Edit ${currentEntry.title}` : "Create Entry";

  async function handleSubmit(formValues: EntryFormValues) {
    const values: EntryFormValues = {
      ...formValues,
      type,
      workspaceId,
      channelId: selectedChannelId,
      tagIds: selectedTagIds,
      assigneeId: selectedAssigneeId,
    };

    if (values.estimatedDuration?.trim() && parsePositiveInt(values.estimatedDuration) === null) {
      setDurationError("Enter a whole number above 0");
      return;
    }

    if (type === "routine" && values.intervalDays?.trim() && parsePositiveInt(values.intervalDays) === null) {
      setIntervalError("Enter a whole number above 0");
      return;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: mode === "edit" ? "Updating entry" : "Creating entry",
    });

    try {
      if (mode === "edit" && currentEntry) {
        await updateEntry(apiToken, currentEntry.id, values);
      } else {
        await createEntry(apiToken, values);
      }

      toast.style = Toast.Style.Success;
      toast.title = mode === "edit" ? "Entry updated" : "Entry created";
      onSaved?.();
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = mode === "edit" ? "Could not update entry" : "Could not create entry";
      toast.message = error instanceof Error ? error.message : undefined;
    }
  }

  async function handleToggleComplete() {
    if (!currentEntry) {
      return;
    }

    await toggleEntryState({
      apiToken,
      entryId: currentEntry.id,
      action: "toggle-complete",
      loadingTitle: currentEntry.completed ? "Marking entry as open" : "Marking entry as done",
      successTitle: currentEntry.completed ? "Entry marked as open" : "Entry marked as done",
      onSuccess() {
        onSaved?.();
        pop();
      },
    });
  }

  async function handleToggleBacklog() {
    if (!currentEntry) {
      return;
    }

    await toggleEntryState({
      apiToken,
      entryId: currentEntry.id,
      action: "toggle-backlog",
      loadingTitle: currentEntry.backlog ? "Moving entry from backlog" : "Moving entry to backlog",
      successTitle: currentEntry.backlog ? "Entry moved from backlog" : "Entry moved to backlog",
      onSuccess() {
        onSaved?.();
        pop();
      },
    });
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm<EntryFormValues>
            title={mode === "edit" ? "Save Entry" : "Create Entry"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          {mode === "edit" && currentEntry ? (
            <>
              <Action
                title={currentEntry.completed ? "Mark as Open" : "Mark as Done"}
                icon={currentEntry.completed ? Icon.Circle : Icon.CheckCircle}
                shortcut={{ modifiers: ["cmd"], key: "e" }}
                onAction={handleToggleComplete}
              />
              <Action
                title={currentEntry.backlog ? "Move from Backlog" : "Move to Backlog"}
                icon={Icon.Tray}
                shortcut={{ modifiers: ["cmd", "shift"], key: "b" }}
                onAction={handleToggleBacklog}
              />
            </>
          ) : null}
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Title" defaultValue={currentEntry?.title ?? ""} autoFocus />
      <Form.TextArea id="description" title="Description" defaultValue={currentEntry?.description ?? ""} />

      <Form.Dropdown
        id="type"
        title="Type"
        value={type}
        onChange={(value) => setType(value === "routine" ? "routine" : "task")}
      >
        <Form.Dropdown.Item value="task" title="Task" icon={{ source: Icon.Circle, tintColor: Color.Green }} />
        <Form.Dropdown.Item value="routine" title="Routine" icon={{ source: Icon.Repeat, tintColor: Color.Purple }} />
      </Form.Dropdown>

      <Form.DatePicker
        id="dueDate"
        title="Due Date"
        defaultValue={currentEntry?.dueDate ? new Date(currentEntry.dueDate) : null}
      />

      {type === "routine" ? (
        <Form.TextField
          id="intervalDays"
          title="Repeat Every"
          placeholder="1"
          info="Number of days between two repetitions of the routine"
          defaultValue={currentEntry?.intervalDays ? String(currentEntry.intervalDays) : "1"}
          error={intervalError}
          onChange={() => setIntervalError(undefined)}
          onBlur={(event) => validatePositiveInt(event.target.value, setIntervalError)}
        />
      ) : null}

      <Form.TextField
        id="estimatedDuration"
        title="Duration"
        placeholder="Minutes"
        info="Estimated duration in minutes"
        defaultValue={currentEntry?.estimatedDuration ? String(currentEntry.estimatedDuration) : ""}
        error={durationError}
        onChange={() => setDurationError(undefined)}
        onBlur={(event) => validatePositiveInt(event.target.value, setDurationError)}
      />

      <Form.Separator />

      {spaces.length > 0 || workspaceId ? (
        <Form.Dropdown id="workspaceId" title="Space" value={workspaceId} onChange={handleSpaceChange}>
          <Form.Dropdown.Item value={PERSONAL_SPACE} title="Personal" icon={Icon.Person} />
          {spaces.map((space) => (
            <Form.Dropdown.Item
              key={space.id}
              value={space.id}
              title={space.name}
              icon={{ source: Icon.TwoPeople, tintColor: space.color }}
            />
          ))}
        </Form.Dropdown>
      ) : null}

      {selectedSpace ? (
        <Form.Dropdown id="assigneeId" title="Assignee" value={selectedAssigneeId} onChange={setAssigneeId}>
          <Form.Dropdown.Item value="" title="Nobody" />
          {selectedSpace.members.map((member) => (
            <Form.Dropdown.Item
              key={member.userId}
              value={member.userId}
              title={member.name}
              icon={member.picture ? { source: member.picture } : Icon.Person}
            />
          ))}
        </Form.Dropdown>
      ) : null}

      <Form.Dropdown id="channelId" title="Channel" value={selectedChannelId} onChange={setChannelId}>
        <Form.Dropdown.Item value="" title="No Channel" />
        {spaceChannels.map((channel: Channel) => (
          <Form.Dropdown.Item
            key={channel.id}
            value={channel.id}
            title={channel.name}
            icon={{ source: Icon.Circle, tintColor: channel.color }}
          />
        ))}
      </Form.Dropdown>

      <Form.TagPicker id="tagIds" title="Tags" value={selectedTagIds} onChange={setTagIds}>
        {spaceTags.map((tag: Tag) => (
          <Form.TagPicker.Item
            key={tag.id}
            value={tag.id}
            title={tag.name}
            icon={{ source: Icon.Tag, tintColor: tag.color }}
          />
        ))}
      </Form.TagPicker>
    </Form>
  );
}
