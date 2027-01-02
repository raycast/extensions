import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  environment,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  type LaunchProps,
  open,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { AI_SERVICES, CHATGPT_MODELS } from "./lib/prompt-urls.js";
import { openPrompt } from "./lib/open-prompt.js";
import { readBrowserUrl } from "./lib/browser-url.js";
import { preparePresetExecution } from "./lib/preset-execution.js";
import { deletePreset, loadPreset, loadPresets } from "./lib/preset-storage.js";
import {
  BROWSERS,
  buildPresetDeeplink,
  canRunPresetImmediately,
  CHATGPT_REASONING_EFFORTS,
  extractTemplateArguments,
  getTemplateArgumentValue,
  type PromptPreset,
  usesBrowserUrl,
} from "./lib/presets.js";
import { PresetConfigForm } from "./preset-config-form.js";

type RunPresetLaunchProps = LaunchProps<{
  arguments: Arguments.RunPresets;
  launchContext: { presetId?: string };
}>;

export default function RunPresetsCommand(props: RunPresetLaunchProps) {
  const [presets, setPresets] = useState<PromptPreset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();

  const initialize = useCallback(async () => {
    setIsLoading(true);
    try {
      let syncError: Error | undefined;
      setPresets(
        await loadPresets(undefined, {
          onSyncError: (error) => {
            syncError = error;
          },
        }),
      );
      setLoadError(undefined);
      if (syncError) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Using saved prompts on this Mac",
          message: `iCloud sync unavailable: ${syncError.message}`,
        });
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const requestedPresetId = props.launchContext?.presetId;
  if (requestedPresetId && !isLoading) {
    const preset = presets.find(
      (candidate) => candidate.id === requestedPresetId,
    );
    if (preset) {
      return <RequestedPreset preset={preset} onPresetChange={updatePreset} />;
    }
  }

  function updatePreset(preset: PromptPreset) {
    setPresets((current) => {
      const existingPreset = current.some(
        (candidate) => candidate.id === preset.id,
      );
      if (!existingPreset) return [...current, preset];
      return current.map((candidate) =>
        candidate.id === preset.id ? preset : candidate,
      );
    });
  }

  async function removePreset(preset: PromptPreset) {
    const confirmed = await confirmAlert({
      title: `Delete “${preset.name}”?`,
      message: "Any Quicklink for this saved prompt will stop finding it.",
      primaryAction: {
        title: "Delete Saved Prompt",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      let syncError: Error | undefined;
      await deletePreset(preset.id, undefined, {
        onSyncError: (error) => {
          syncError = error;
        },
      });
      setPresets((current) =>
        current.filter((candidate) => candidate.id !== preset.id),
      );
      await showToast({
        style: syncError ? Toast.Style.Failure : Toast.Style.Success,
        title: syncError
          ? `Deleted ${preset.name} on this Mac`
          : `Deleted ${preset.name}`,
        message: syncError
          ? `iCloud sync pending: ${syncError.message}`
          : undefined,
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not delete saved prompt",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={presets.length > 0 && !requestedPresetId}
      searchBarPlaceholder="Search saved prompts…"
    >
      {loadError !== undefined ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Saved Prompts"
          description={loadError}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={initialize}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Stars}
          title={
            requestedPresetId
              ? "Saved Prompt Not Found"
              : "No Saved Prompts Yet"
          }
          description={
            requestedPresetId
              ? "It may have been deleted. You can remove its Quicklink."
              : "Create a reusable prompt template and choose where it opens."
          }
          actions={
            requestedPresetId ? undefined : (
              <ActionPanel>
                <Action.Push
                  title="Create Saved Prompt"
                  icon={Icon.Plus}
                  target={<PresetConfigForm onSave={updatePreset} />}
                />
              </ActionPanel>
            )
          }
        />
      )}
      {!requestedPresetId
        ? presets.map((preset) => (
            <List.Item
              key={preset.id}
              icon={Icon.Stars}
              title={preset.name}
              keywords={presetServices(preset).map(({ name }) => name)}
              accessories={
                preset.hotkey
                  ? [{ tag: preset.hotkey, tooltip: "Quicklink hotkey" }]
                  : undefined
              }
              detail={<PresetDetail preset={preset} />}
              actions={
                <ActionPanel>
                  <RunPresetAction
                    preset={preset}
                    onPresetChange={updatePreset}
                  />
                  <Action.Push
                    title="Edit Saved Prompt"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={
                      <PresetConfigForm preset={preset} onSave={updatePreset} />
                    }
                  />
                  <Action.Push
                    title="Duplicate Saved Prompt"
                    icon={Icon.Duplicate}
                    shortcut={Keyboard.Shortcut.Common.Duplicate}
                    target={
                      <PresetConfigForm
                        preset={preset}
                        duplicate
                        onSave={updatePreset}
                      />
                    }
                  />
                  <Action.CreateQuicklink
                    title="Create Quicklink for Saved Prompt"
                    icon={Icon.Link}
                    quicklink={{
                      name: preset.name,
                      link: buildPresetDeeplink(
                        environment.ownerOrAuthorName,
                        environment.extensionName,
                        preset.id,
                      ),
                    }}
                  />
                  <Action.Push
                    title="Create Saved Prompt"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    target={<PresetConfigForm onSave={updatePreset} />}
                  />
                  <Action
                    title="Delete Saved Prompt"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => removePreset(preset)}
                  />
                </ActionPanel>
              }
            />
          ))
        : null}
    </List>
  );
}

function presetServices(preset: PromptPreset) {
  return AI_SERVICES.filter((service) => preset.serviceCounts[service.id] > 0);
}

function PresetDetail({ preset }: { preset: PromptPreset }) {
  const argumentNames = extractTemplateArguments(preset.template);
  const hasChatGPT = (preset.serviceCounts.chatgpt ?? 0) > 0;
  const model = preset.chatgpt?.model;
  return (
    <List.Item.Detail
      markdown={`## ${preset.name}\n\n${preset.template.replaceAll(/\{[^{}\s]+\}/g, "`$&`")}`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="Opens">
            {presetServices(preset).map((service) => {
              const count = preset.serviceCounts[service.id] ?? 0;
              return (
                <List.Item.Detail.Metadata.TagList.Item
                  key={service.id}
                  text={`${service.name} · ${count} tab${count === 1 ? "" : "s"}`}
                  icon={getFavicon(service.url)}
                />
              );
            })}
          </List.Item.Detail.Metadata.TagList>
          {preset.browser ? (
            <List.Item.Detail.Metadata.Label
              title="Browser"
              text={
                BROWSERS.find(({ value }) => value === preset.browser)?.title
              }
            />
          ) : null}
          {preset.hotkey ? (
            <List.Item.Detail.Metadata.Label
              title="Hotkey"
              text={preset.hotkey}
              icon={Icon.Keyboard}
            />
          ) : null}
          <List.Item.Detail.Metadata.TagList title="Input">
            {usesBrowserUrl(preset.template) ? (
              <List.Item.Detail.Metadata.TagList.Item
                text="Current tab URL"
                icon={Icon.Globe}
                color={Color.Blue}
              />
            ) : null}
            {argumentNames.map((name) => (
              <List.Item.Detail.Metadata.TagList.Item key={name} text={name} />
            ))}
            {argumentNames.length === 0 && !usesBrowserUrl(preset.template) ? (
              <List.Item.Detail.Metadata.TagList.Item text="None" />
            ) : null}
          </List.Item.Detail.Metadata.TagList>
          {hasChatGPT ? (
            <>
              <List.Item.Detail.Metadata.Label
                title="ChatGPT model"
                text={
                  CHATGPT_MODELS.find(({ value }) => value === model)?.title ??
                  model ??
                  "Default"
                }
              />
              <List.Item.Detail.Metadata.Label
                title="ChatGPT reasoning"
                text={
                  CHATGPT_REASONING_EFFORTS.find(
                    ({ value }) => value === preset.chatgpt?.reasoningEffort,
                  )?.title ?? "Default"
                }
              />
              <List.Item.Detail.Metadata.Label
                title="Temporary chat"
                text={preset.chatgpt?.temporaryChat ? "On" : "Off"}
              />
            </>
          ) : null}
          {(preset.serviceCounts.gemini ?? 0) > 0 ? (
            <List.Item.Detail.Metadata.Label
              title="Gemini Deep research"
              text={preset.gemini?.deepResearch ? "On" : "Off"}
            />
          ) : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

export function RunPresetForm({
  preset,
  onPresetChange,
}: {
  preset: PromptPreset;
  onPresetChange: (preset: PromptPreset) => void;
}) {
  const preferences = getPreferenceValues<Preferences.RunPresets>();
  const [isLoading, setIsLoading] = useState(false);
  const [currentPreset, setCurrentPreset] = useState(preset);
  const [argumentValues, setArgumentValues] = useState<Record<string, string>>(
    {},
  );
  const [argumentErrors, setArgumentErrors] = useState<Record<string, string>>(
    {},
  );
  const argumentsInTemplate = extractTemplateArguments(currentPreset.template);

  useEffect(() => {
    setCurrentPreset(preset);
    setArgumentErrors({});
  }, [preset]);

  function handlePresetChange(nextPreset: PromptPreset) {
    setCurrentPreset(nextPreset);
    onPresetChange(nextPreset);
  }

  async function handleSubmit(values: Record<string, string>) {
    const missingArgument = argumentsInTemplate.find(
      (argument) => !getTemplateArgumentValue(values, argument)?.trim(),
    );
    if (missingArgument) {
      setArgumentErrors(
        Object.fromEntries(
          argumentsInTemplate
            .filter(
              (argument) => !getTemplateArgumentValue(values, argument)?.trim(),
            )
            .map((argument) => [argument, `Enter a value for {${argument}}`]),
        ),
      );
      return false;
    }

    setIsLoading(true);
    try {
      await executePreset(
        currentPreset,
        values,
        preferences.browser,
        handlePresetChange,
      );
    } finally {
      setIsLoading(false);
    }
  }

  const totalTabs = Object.values(currentPreset.serviceCounts).reduce(
    (sum, count) => sum + count,
    0,
  );

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={currentPreset.name}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Run Saved Prompt"
            icon={Icon.Airplane}
            onSubmit={handleSubmit}
          />
          <Action.Push
            title="Edit Saved Prompt"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={
              <PresetConfigForm
                preset={currentPreset}
                onSave={handlePresetChange}
              />
            }
          />
        </ActionPanel>
      }
    >
      {argumentsInTemplate.map((argument, index) => (
        <Form.TextField
          key={argument}
          id={argument}
          title={formatArgumentTitle(argument)}
          placeholder={`Value for {${argument}}`}
          value={getTemplateArgumentValue(argumentValues, argument) ?? ""}
          error={getTemplateArgumentValue(argumentErrors, argument)}
          onBlur={(event) =>
            setArgumentErrors((current) => ({
              ...current,
              [argument]: event.target.value?.trim()
                ? ""
                : `Enter a value for {${argument}}`,
            }))
          }
          onChange={(value) => {
            setArgumentValues((current) => ({
              ...current,
              [argument]: value,
            }));
            setArgumentErrors((current) =>
              getTemplateArgumentValue(current, argument)
                ? { ...current, [argument]: "" }
                : current,
            );
          }}
          autoFocus={index === 0}
        />
      ))}
      {argumentsInTemplate.length === 0 ? (
        <Form.Description
          title="Prompt"
          text="This saved prompt has no arguments and is ready to run."
        />
      ) : null}
      <Form.Description
        title="Delivery"
        text={`Opens ${totalTabs} tab${totalTabs === 1 ? "" : "s"}. Prompts are included in browser URLs and may appear in history and sync.`}
      />
    </Form>
  );
}

export function RunPresetAction({
  preset,
  onPresetChange,
}: {
  preset: PromptPreset;
  onPresetChange: (preset: PromptPreset) => void;
}) {
  const preferences = getPreferenceValues<Preferences.RunPresets>();
  const isRunning = useRef(false);

  async function runImmediately() {
    if (isRunning.current) return;

    isRunning.current = true;
    try {
      await executePreset(preset, {}, preferences.browser, onPresetChange);
    } finally {
      isRunning.current = false;
    }
  }

  if (canRunPresetImmediately(preset)) {
    return (
      <Action
        title="Run Saved Prompt"
        icon={Icon.Airplane}
        onAction={runImmediately}
      />
    );
  }

  return (
    <Action.Push
      title="Run Saved Prompt"
      icon={Icon.Airplane}
      target={<RunPresetForm preset={preset} onPresetChange={onPresetChange} />}
    />
  );
}

function RequestedPreset({
  preset,
  onPresetChange,
}: {
  preset: PromptPreset;
  onPresetChange: (preset: PromptPreset) => void;
}) {
  return canRunPresetImmediately(preset) ? (
    <AutoRunPreset preset={preset} onPresetChange={onPresetChange} />
  ) : (
    <RunPresetForm preset={preset} onPresetChange={onPresetChange} />
  );
}

function AutoRunPreset({
  preset,
  onPresetChange,
}: {
  preset: PromptPreset;
  onPresetChange: (preset: PromptPreset) => void;
}) {
  const preferences = getPreferenceValues<Preferences.RunPresets>();
  const [isLoading, setIsLoading] = useState(true);
  const hasAutomaticallyRun = useRef(false);
  const isRunning = useRef(false);

  const runPreset = useCallback(async () => {
    if (isRunning.current) return;

    isRunning.current = true;
    setIsLoading(true);
    try {
      await executePreset(preset, {}, preferences.browser, onPresetChange);
    } finally {
      isRunning.current = false;
      setIsLoading(false);
    }
  }, [onPresetChange, preferences.browser, preset]);

  useEffect(() => {
    if (hasAutomaticallyRun.current) return;

    hasAutomaticallyRun.current = true;
    void runPreset();
  }, [runPreset]);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={preset.name}
      markdown={
        isLoading
          ? "Opening the configured tabs…"
          : "The automatic run finished with an issue. You can retry or edit the saved prompt."
      }
      actions={
        <ActionPanel>
          <Action
            title="Run Saved Prompt Again"
            icon={Icon.Airplane}
            onAction={runPreset}
          />
          <Action.Push
            title="Edit Saved Prompt"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={
              <PresetConfigForm preset={preset} onSave={onPresetChange} />
            }
          />
        </ActionPanel>
      }
    />
  );
}

async function executePreset(
  preset: PromptPreset,
  values: Record<string, string>,
  browser: string,
  onPresetChange: (preset: PromptPreset) => void,
): Promise<void> {
  await showToast({
    style: Toast.Style.Animated,
    title: "Preparing saved prompt…",
    message: `Running ${preset.name}`,
  });

  try {
    let syncError: Error | undefined;
    const prepared = await preparePresetExecution(
      preset,
      values,
      (id) =>
        loadPreset(id, undefined, {
          onSyncError: (error) => {
            syncError = error;
          },
        }),
      readBrowserUrl,
    );
    if (prepared.status === "missing") {
      await showToast({
        style: Toast.Style.Failure,
        title: syncError
          ? "Saved prompt unavailable on this Mac"
          : "Saved prompt is no longer available",
        message: syncError
          ? `iCloud sync unavailable: ${syncError.message}`
          : "It may have been deleted in another Raycast window.",
      });
      return;
    }
    if (prepared.status === "changed") {
      onPresetChange(prepared.preset);
      await showToast({
        style: Toast.Style.Failure,
        title: "Saved prompt changed",
        message: syncError
          ? `Review the local saved prompt and run it again. iCloud sync unavailable: ${syncError.message}`
          : "Review the updated saved prompt and run it again.",
      });
      return;
    }

    const requests = prepared.requests;
    if (requests.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "This saved prompt has no enabled services",
        message: syncError
          ? `iCloud sync unavailable: ${syncError.message}`
          : undefined,
      });
      return;
    }

    const preferences = getPreferenceValues<Preferences.RunPresets>();
    const result = await openPrompt(
      requests,
      prepared.prompt,
      preset,
      { ...preferences, browser },
      open,
    );
    const { automationWarning } = result;
    if (result.failed > 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: `${result.succeeded}/${result.total} tabs opened`,
        message: [
          ...result.errors.slice(0, 3),
          ...(automationWarning ? [automationWarning] : []),
          ...(syncError
            ? [`iCloud sync unavailable: ${syncError.message}`]
            : []),
        ].join("; "),
      });
    } else {
      await showToast({
        style:
          syncError || automationWarning
            ? Toast.Style.Failure
            : Toast.Style.Success,
        title: `Opened ${result.succeeded} tab${result.succeeded === 1 ? "" : "s"}`,
        message:
          [
            automationWarning,
            syncError
              ? `Used the local saved prompt. iCloud sync unavailable: ${syncError.message}`
              : undefined,
          ]
            .filter(Boolean)
            .join("; ") || undefined,
      });
      await popToRoot();
    }
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function formatArgumentTitle(argument: string): string {
  const words = argument.replaceAll(/[-_]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
