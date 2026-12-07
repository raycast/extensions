import { Action, ActionPanel, Color, Form, Icon, Image, Toast, showToast, useNavigation } from "@raycast/api";
import { FormValidation, useFetch, useForm } from "@raycast/utils";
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
import { primaryShortcut } from "./shortcuts";

function validatePositiveInt(value: string | undefined) {
  return value?.trim() && parsePositiveInt(value) === null ? "Enter a whole number above 0" : undefined;
}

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
  const {
    data: channels = [],
    isLoading: isLoadingChannels,
    error: channelsError,
  } = useFetch<Channel[], Channel[]>(`${API_BASE_URL}/channels`, {
    headers: apiHeaders(apiToken),
    parseResponse: parseChannelsResponse,
    initialData: [],
  });
  const {
    data: tags = [],
    isLoading: isLoadingTags,
    error: tagsError,
  } = useFetch<Tag[], Tag[]>(`${API_BASE_URL}/tags`, {
    headers: apiHeaders(apiToken),
    parseResponse: parseTagsResponse,
    initialData: [],
  });
  const { data: spaces = [], isLoading: isLoadingSpaces, error: spacesError } = useSpaces(apiToken);

  const currentEntry = latestEntry ?? entry;
  const isLoading = (mode === "edit" && isLoadingEntry) || isLoadingChannels || isLoadingTags || isLoadingSpaces;
  const navigationTitle = mode === "edit" && currentEntry ? `Edit ${currentEntry.title}` : "Create Entry";

  const { handleSubmit, itemProps, values, setValue } = useForm<EntryFormValues>({
    initialValues: {
      title: entry?.title ?? "",
      description: entry?.description ?? "",
      type: entry?.type === "routine" ? "routine" : "task",
      workspaceId: entry?.workspaceId || PERSONAL_SPACE,
      assigneeId: entry?.assigneeId ?? "",
      channelId: entry?.channelId ?? "",
      tagIds: entry?.tagIds ?? [],
      dueDate: entry?.dueDate ? new Date(entry.dueDate) : null,
      estimatedDuration: entry?.estimatedDuration ? String(entry.estimatedDuration) : "",
      intervalDays: entry?.intervalDays ? String(entry.intervalDays) : "1",
    },
    validation: {
      title: FormValidation.Required,
      estimatedDuration: validatePositiveInt,
      intervalDays: validatePositiveInt,
    },
    async onSubmit(formValues) {
      await save({
        ...formValues,
        channelId: selectedChannelId,
        tagIds: selectedTagIds,
        assigneeId: selectedAssigneeId,
      });
    },
  });

  // A list that is still loading or failed to load says nothing about the
  // entry, so its current choice is kept rather than cleared. Raycast also
  // reports a dropdown's first item as a change when the value is not among
  // its items yet; those reports are ignored until the list is known.
  const channelsKnown = !isLoadingChannels && !channelsError;
  const tagsKnown = !isLoadingTags && !tagsError;
  const spacesKnown = !isLoadingSpaces && !spacesError;

  const activeChannels = channels.filter((channel) => !channel.archived || channel.id === values.channelId);
  const activeTags = tags.filter((tag) => !tag.archived || values.tagIds.includes(tag.id));
  const spaceChannels = activeChannels.filter((channel) => inSpace(channel, values.workspaceId));
  const spaceTags = activeTags.filter((tag) => inSpace(tag, values.workspaceId));
  const selectedSpace = spaces.find((space) => space.id === values.workspaceId);
  const selectedChannelId =
    !channelsKnown || spaceChannels.some((channel) => channel.id === values.channelId) ? values.channelId : "";
  const selectedTagIds = tagsKnown
    ? values.tagIds.filter((id) => spaceTags.some((tag) => tag.id === id))
    : values.tagIds;
  const selectedAssigneeId =
    !spacesKnown || selectedSpace?.members.some((member) => member.userId === values.assigneeId)
      ? values.assigneeId
      : "";

  // Channels, tags and the assignee belong to one space, so they are dropped
  // when the entry moves to another one.
  function handleSpaceChange(nextWorkspaceId: string) {
    if (nextWorkspaceId === values.workspaceId) {
      return;
    }

    setValue("workspaceId", nextWorkspaceId);
    setValue("channelId", "");
    setValue("tagIds", []);
    setValue("assigneeId", "");
  }

  async function save(entryValues: EntryFormValues) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: mode === "edit" ? "Updating entry" : "Creating entry",
    });

    try {
      if (mode === "edit" && currentEntry) {
        await updateEntry(apiToken, currentEntry.id, entryValues);
      } else {
        await createEntry(apiToken, entryValues);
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
          <Action.SubmitForm
            title={mode === "edit" ? "Save Entry" : "Create Entry"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          {mode === "edit" && currentEntry ? (
            <>
              <Action
                title={currentEntry.completed ? "Mark as Open" : "Mark as Done"}
                icon={currentEntry.completed ? Icon.Circle : Icon.CheckCircle}
                shortcut={primaryShortcut("e")}
                onAction={handleToggleComplete}
              />
              <Action
                title={currentEntry.backlog ? "Move from Backlog" : "Move to Backlog"}
                icon={Icon.Tray}
                shortcut={primaryShortcut("b", true)}
                onAction={handleToggleBacklog}
              />
            </>
          ) : null}
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" autoFocus {...itemProps.title} />
      <Form.TextArea title="Description" {...itemProps.description} />

      <Form.Dropdown
        id="type"
        title="Type"
        value={values.type}
        onChange={(value) => setValue("type", value === "routine" ? "routine" : "task")}
      >
        <Form.Dropdown.Item value="task" title="Task" icon={{ source: Icon.Circle, tintColor: Color.Green }} />
        <Form.Dropdown.Item value="routine" title="Routine" icon={{ source: Icon.Repeat, tintColor: Color.Purple }} />
      </Form.Dropdown>

      <Form.DatePicker title="Due Date" {...itemProps.dueDate} />

      {values.type === "routine" ? (
        <Form.TextField
          title="Repeat Every"
          placeholder="1"
          info="Number of days between two repetitions of the routine"
          {...itemProps.intervalDays}
        />
      ) : null}

      <Form.TextField
        title="Duration"
        placeholder="Minutes"
        info="Estimated duration in minutes"
        {...itemProps.estimatedDuration}
      />

      <Form.Separator />

      {!isLoadingSpaces && (spaces.length > 0 || values.workspaceId !== PERSONAL_SPACE) ? (
        <Form.Dropdown
          title="Space"
          {...itemProps.workspaceId}
          onChange={(value) => spacesKnown && handleSpaceChange(value)}
        >
          <Form.Dropdown.Item value={PERSONAL_SPACE} title="Personal" icon={Icon.Person} />
          {spaces.map((space) => (
            <Form.Dropdown.Item
              key={space.id}
              value={space.id}
              title={space.name}
              icon={{ source: Icon.Layers, tintColor: space.color }}
            />
          ))}
        </Form.Dropdown>
      ) : null}

      {selectedSpace ? (
        <Form.Dropdown
          title="Assignee"
          {...itemProps.assigneeId}
          value={selectedAssigneeId}
          onChange={(value) => spacesKnown && setValue("assigneeId", value)}
        >
          <Form.Dropdown.Item value="" title="Nobody" />
          {selectedSpace.members.map((member) => (
            <Form.Dropdown.Item
              key={member.userId}
              value={member.userId}
              title={member.name}
              icon={member.picture ? { source: member.picture, mask: Image.Mask.Circle } : Icon.Person}
            />
          ))}
        </Form.Dropdown>
      ) : null}

      {isLoadingChannels ? null : (
        <Form.Dropdown
          title="Channel"
          {...itemProps.channelId}
          value={selectedChannelId}
          onChange={(value) => channelsKnown && setValue("channelId", value)}
        >
          <Form.Dropdown.Item value="" title="No Channel" />
          {spaceChannels.map((channel) => (
            <Form.Dropdown.Item
              key={channel.id}
              value={channel.id}
              title={channel.name}
              icon={{ source: Icon.Circle, tintColor: channel.color }}
            />
          ))}
        </Form.Dropdown>
      )}

      <Form.TagPicker title="Tags" {...itemProps.tagIds} value={selectedTagIds}>
        {spaceTags.map((tag) => (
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
