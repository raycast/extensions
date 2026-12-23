import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  Keyboard,
  LocalStorage,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useFetch, useForm } from "@raycast/utils";
import { useEffect, useState } from "react";

import { normalizePreferences, type RawPreferences, validatePreferences } from "./preferences";
import {
  RECENT_ISSUES_STORAGE_KEY,
  formatRecentIssueText,
  parseRecentIssues,
  prependRecentIssue,
  serializeRecentIssues,
  type RecentIssue,
} from "./recent-issues";
import {
  buildInitialTaskFormValues,
  normalizeTaskFormValues,
  sanitizeSelectedComponents,
  type TaskFormValues,
} from "./task-form";
import {
  buildTrackerIssueUrl,
  createTrackerClient,
  filterActiveSprints,
  formatSprintDate,
  getComponentTitle,
  getComponentValue,
  getSprintApiId,
  getSprintFormValue,
  type Component,
  type Queue,
  type Sprint,
} from "./tracker";

export default function Command() {
  const preferences = normalizePreferences(getPreferenceValues<RawPreferences>());
  const preferenceErrors = validatePreferences(preferences);

  if (preferenceErrors.length > 0) {
    return <PreferencesDetail errors={preferenceErrors} />;
  }

  return <TaskFormScreen preferences={preferences} />;
}

function TaskFormScreen({ preferences }: { preferences: ReturnType<typeof normalizePreferences> }) {
  const { push } = useNavigation();
  const client = createTrackerClient(preferences);
  const [recentIssues, setRecentIssues] = useState<RecentIssue[]>([]);
  const { handleSubmit, itemProps, reset, setValue, values } = useForm<TaskFormValues>({
    initialValues: buildInitialTaskFormValues(),
    onSubmit(values) {
      const normalizedValues = normalizeTaskFormValues(values);
      const selectedComponents = availableComponents.filter((component) =>
        normalizedValues.components.includes(getComponentValue(component)),
      );
      const selectedSprintOption = sprintOptions.find((option) => option.formValue === normalizedValues.sprint);
      const selectedSprint = selectedSprintOption?.sprint;

      push(
        <TaskPreview
          values={normalizedValues}
          preferences={preferences}
          queueName={queueName}
          selectedComponents={selectedComponents}
          selectedSprint={selectedSprint}
          selectedSprintApiId={selectedSprintOption?.apiId}
          onCreated={(issue) => {
            reset(buildInitialTaskFormValues());
            void persistRecentIssue(issue)
              .then(setRecentIssues)
              .catch(() => undefined);
          }}
        />,
      );
    },
    validation: {
      summary: (value) => (value && value.trim().length > 0 ? undefined : "Summary is required"),
    },
  });

  const {
    data: queue,
    error: queueError,
    isLoading: isLoadingQueue,
    revalidate: revalidateQueue,
  } = useFetch<Queue>(client.urls.queue, {
    headers: client.headers,
  });
  const {
    data: components = [],
    error: componentsError,
    isLoading: isLoadingComponents,
    revalidate: revalidateComponents,
  } = useFetch<Component[], Component[]>(client.urls.components, {
    headers: client.headers,
    initialData: [],
  });
  const {
    data: sprints = [],
    error: sprintsError,
    isLoading: isLoadingSprints,
    revalidate: revalidateSprints,
  } = useFetch<Sprint[], Sprint[]>(client.urls.sprints ?? "", {
    headers: client.headers,
    execute: Boolean(client.urls.sprints),
    initialData: [],
  });

  const queueName = queue?.name || preferences.yandexQueue;
  const availableComponents = components.filter((component) => getComponentValue(component));
  const activeSprints = filterActiveSprints(sprints);
  const sprintOptions = activeSprints
    .map((sprint) => ({
      sprint,
      formValue: getSprintFormValue(sprint),
      apiId: getSprintApiId(sprint),
    }))
    .filter((option) => option.formValue && option.apiId);
  const sanitizedComponentValues =
    isLoadingComponents || componentsError
      ? values.components
      : sanitizeSelectedComponents(
          values.components,
          availableComponents.map((component) => getComponentValue(component)),
        );
  const needsComponentSelectionSync =
    !isLoadingComponents && !componentsError && sanitizedComponentValues.join("|") !== values.components.join("|");
  const metadataMessages = [
    queueError
      ? `Queue details couldn't be loaded: ${formatError(queueError)}. Task creation still works with the configured queue key.`
      : undefined,
    componentsError
      ? `Components couldn't be loaded: ${formatError(componentsError)}. You can still create tasks without components.`
      : undefined,
    preferences.yandexBoardId && sprintsError
      ? `Sprints couldn't be loaded: ${formatError(sprintsError)}. You can still create tasks without a sprint.`
      : undefined,
    preferences.yandexBoardId && !sprintsError && !isLoadingSprints && activeSprints.length === 0
      ? `No active sprints were found for board ${preferences.yandexBoardId}.`
      : undefined,
  ].filter((message): message is string => typeof message === "string");

  useEffect(() => {
    void loadRecentIssues()
      .then(setRecentIssues)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (isLoadingComponents || componentsError) {
      return;
    }

    const nextComponents = sanitizedComponentValues;

    if (nextComponents.length !== values.components.length) {
      setValue("components", nextComponents);
    }
  }, [componentsError, isLoadingComponents, sanitizedComponentValues, setValue, values.components]);

  useEffect(() => {
    if (!preferences.yandexBoardId || isLoadingSprints || sprintsError || !values.sprint) {
      return;
    }

    const allowedSprintValues = new Set(sprintOptions.map((option) => option.formValue));
    if (!allowedSprintValues.has(values.sprint)) {
      setValue("sprint", "");
    }
  }, [isLoadingSprints, preferences.yandexBoardId, setValue, sprintOptions, sprintsError, values.sprint]);

  if (needsComponentSelectionSync) {
    return <Detail isLoading markdown="Loading issue form..." />;
  }

  function reloadMetadata() {
    revalidateQueue();
    revalidateComponents();

    if (client.urls.sprints) {
      revalidateSprints();
    }
  }

  return (
    <Form
      isLoading={isLoadingQueue || isLoadingComponents || isLoadingSprints}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Preview Issue" icon={Icon.Eye} onSubmit={handleSubmit} />
          <Action title="Reload Metadata" onAction={reloadMetadata} icon={Icon.ArrowClockwise} />
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
          <Action title="Reset Form" onAction={() => reset(buildInitialTaskFormValues())} icon={Icon.Trash} />
          {recentIssues.length > 0 ? (
            <ActionPanel.Section title="Recently Created">
              {recentIssues.map((issue) => (
                <Action.OpenInBrowser
                  key={issue.key}
                  title={issue.summary ? `${issue.key}: ${issue.summary}` : `Open ${issue.key}`}
                  url={buildTrackerIssueUrl(preferences.yandexTrackerUrl, issue.key)}
                  icon={Icon.Link}
                />
              ))}
            </ActionPanel.Section>
          ) : null}
        </ActionPanel>
      }
    >
      <Form.Description text={`Create a new issue in the ${queueName} queue.`} />
      {metadataMessages.map((message) => (
        <Form.Description key={message} text={message} />
      ))}
      <Form.TextField {...itemProps.summary} title="Summary" placeholder="Issue title" />
      <Form.TextArea
        {...itemProps.description}
        title="Description"
        placeholder="Issue description (Markdown supported)"
        enableMarkdown
      />
      <Form.TagPicker {...itemProps.components} storeValue={false} title="Components" placeholder="Select components">
        {availableComponents.map((component) => (
          <Form.TagPicker.Item
            key={getComponentValue(component)}
            value={getComponentValue(component)}
            title={getComponentTitle(component)}
          />
        ))}
      </Form.TagPicker>
      {preferences.yandexBoardId ? (
        <Form.Dropdown {...itemProps.sprint} storeValue={false} title="Sprint">
          <Form.Dropdown.Item value="" title="No Sprint" icon={Icon.Circle} />
          {sprintOptions.map((option) => {
            const sprint = option.sprint;
            const formattedStartDate = formatSprintDate(sprint.startDate);
            const formattedEndDate = formatSprintDate(sprint.endDate);
            const dateRange =
              formattedStartDate || formattedEndDate ? ` (${formattedStartDate} - ${formattedEndDate})` : "";

            return (
              <Form.Dropdown.Item
                key={option.formValue}
                value={option.formValue}
                title={`${sprint.name}${dateRange}`}
                icon={Icon.Calendar}
              />
            );
          })}
        </Form.Dropdown>
      ) : null}
      {recentIssues.length > 0 ? <Form.Separator /> : null}
      {recentIssues.map((issue) => (
        <Form.Description
          key={issue.key}
          title={issue.key}
          text={formatRecentIssueText(issue, preferences.yandexTrackerUrl)}
        />
      ))}
    </Form>
  );
}

function TaskPreview({
  values,
  preferences,
  selectedComponents,
  selectedSprint,
  selectedSprintApiId,
  onCreated,
  queueName,
}: {
  values: TaskFormValues;
  preferences: ReturnType<typeof normalizePreferences>;
  selectedComponents: Component[];
  selectedSprint?: Sprint;
  selectedSprintApiId?: string;
  onCreated: (issue: RecentIssue) => void;
  queueName: string;
}) {
  const { pop } = useNavigation();
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleConfirm() {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Creating issue...",
    });

    try {
      const client = createTrackerClient(preferences);
      const issue = await client.createIssue({
        ...values,
        sprint: selectedSprintApiId ?? "",
      });

      onCreated({
        key: issue.key,
        summary: values.summary,
      });

      toast.style = Toast.Style.Success;
      toast.title = "Issue created";
      toast.message = `Key: ${issue.key}`;

      setCreatedKey(issue.key);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to create issue";
      toast.message = formatError(error);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (createdKey) {
    const trackerUrl = buildTrackerIssueUrl(preferences.yandexTrackerUrl, createdKey);

    return (
      <Detail
        navigationTitle="Issue Created"
        markdown={`# Issue Created\n\nIssue key: **${createdKey}**\n\n[Open issue in browser](${trackerUrl})`}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser url={trackerUrl} />
            <Action.CopyToClipboard title="Copy Issue Key" content={createdKey} icon={Icon.Clipboard} />
            <Action
              title="Create Another Issue"
              onAction={pop}
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
            />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Detail
      isLoading={isSubmitting}
      markdown={`# ${values.summary}\n\n${values.description || "*No description provided*"}\n\n---\nReview the details in the sidebar and press Enter to create the issue.`}
      navigationTitle="Confirm Issue"
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Queue" text={queueName} icon={Icon.List} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Sprint"
            text={selectedSprint?.name || "No Sprint"}
            icon={selectedSprint ? Icon.Calendar : Icon.Circle}
          />
          <Detail.Metadata.TagList title="Components">
            {selectedComponents.length > 0 ? (
              selectedComponents.map((component) => (
                <Detail.Metadata.TagList.Item
                  key={component.id}
                  text={component.name || component.display}
                  color="#eed202"
                />
              ))
            ) : (
              <Detail.Metadata.TagList.Item text="None" />
            )}
          </Detail.Metadata.TagList>
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action title="Confirm and Create" onAction={handleConfirm} icon={Icon.Checkmark} />
          <Action title="Back to Form" onAction={pop} icon={Icon.ArrowLeft} />
        </ActionPanel>
      }
    />
  );
}

function PreferencesDetail({ errors }: { errors: string[] }) {
  return (
    <Detail
      markdown={`# Extension Preferences Need Attention\n\n${errors.map((error) => `- ${error}`).join("\n")}`}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
        </ActionPanel>
      }
    />
  );
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

async function loadRecentIssues(): Promise<RecentIssue[]> {
  const raw = await LocalStorage.getItem(RECENT_ISSUES_STORAGE_KEY);

  return parseRecentIssues(raw);
}

async function persistRecentIssue(issue: RecentIssue): Promise<RecentIssue[]> {
  const next = prependRecentIssue(await loadRecentIssues(), issue);

  await LocalStorage.setItem(RECENT_ISSUES_STORAGE_KEY, serializeRecentIssues(next));

  return next;
}
