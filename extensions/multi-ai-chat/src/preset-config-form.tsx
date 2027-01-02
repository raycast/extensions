import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import { Fragment, useRef, useState } from "react";
import {
  AI_SERVICES,
  type AIServiceId,
  CHATGPT_MODELS,
} from "./lib/prompt-urls.js";
import { upsertPreset } from "./lib/preset-storage.js";
import {
  BROWSERS,
  CHATGPT_REASONING_EFFORTS,
  DEFAULT_SERVICE_COUNTS,
  parseBrowser,
  parseChatGPTOptions,
  parseGeminiOptions,
  parseHotkeyLabel,
  type PromptPreset,
  type PresetServiceCounts,
} from "./lib/presets.js";

type PresetFormValues = {
  name: string;
  template: string;
  hotkey: string;
  browser: string;
  chatgptTemporaryChat: boolean;
  chatgptModel: string;
  chatgptReasoningEffort: string;
  geminiDeepResearch: boolean;
} & Record<AIServiceId, string>;

const TAB_OPTIONS = [0, 1, 2, 3, 4, 5];

interface PresetConfigFormProps {
  preset?: PromptPreset;
  /** Prefill from `preset` but save as a new saved prompt. */
  duplicate?: boolean;
  onSave: (preset: PromptPreset) => void;
}

export function PresetConfigForm({
  preset,
  duplicate = false,
  onSave,
}: PresetConfigFormProps) {
  const [presetId] = useState(() =>
    preset && !duplicate ? preset.id : randomUUID(),
  );
  const isSaving = useRef(false);
  const [isLoading, setIsLoading] = useState(false);
  const [nameError, setNameError] = useState<string>();
  const [templateError, setTemplateError] = useState<string>();
  const [hotkeyError, setHotkeyError] = useState<string>();
  const { pop } = useNavigation();

  async function handleSubmit(values: PresetFormValues) {
    if (isSaving.current) return;
    const name = values.name?.trim() ?? "";
    const template = values.template ?? "";
    if (!name || !template.trim()) {
      setNameError(name ? undefined : "Enter a name");
      setTemplateError(template.trim() ? undefined : "Enter a prompt template");
      return false;
    }

    const serviceCounts = Object.fromEntries(
      AI_SERVICES.map((service) => [
        service.id,
        Number.parseInt(values[service.id] || "0", 10),
      ]),
    ) as PresetServiceCounts;
    if (Object.values(serviceCounts).every((count) => count === 0)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Select at least one service",
      });
      return;
    }

    const chatgpt = parseChatGPTOptions({
      temporaryChat: values.chatgptTemporaryChat,
      model: values.chatgptModel,
      reasoningEffort: values.chatgptReasoningEffort,
    });
    const gemini = parseGeminiOptions({
      deepResearch: values.geminiDeepResearch,
    });
    const browser = parseBrowser(values.browser);
    const hotkey = parseHotkeyLabel(values.hotkey);
    if (values.hotkey?.trim() && !hotkey) {
      setHotkeyError("Use 40 characters or fewer");
      return false;
    }
    const nextPreset: PromptPreset = {
      id: presetId,
      name,
      template,
      serviceCounts,
      ...(chatgpt ? { chatgpt } : {}),
      ...(gemini ? { gemini } : {}),
      ...(browser ? { browser } : {}),
      ...(hotkey ? { hotkey } : {}),
    };
    isSaving.current = true;
    setIsLoading(true);
    try {
      let syncError: Error | undefined;
      await upsertPreset(nextPreset, undefined, {
        onSyncError: (error) => {
          syncError = error;
        },
      });
      onSave(nextPreset);
      await showToast({
        style: syncError ? Toast.Style.Failure : Toast.Style.Success,
        title: syncError ? `Saved ${name} on this Mac` : `Saved ${name}`,
        message: syncError
          ? `iCloud sync pending: ${syncError.message}`
          : undefined,
      });
      await pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not save prompt",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      isSaving.current = false;
      setIsLoading(false);
    }
  }

  const counts = preset?.serviceCounts ?? DEFAULT_SERVICE_COUNTS;
  const savedModel = preset?.chatgpt?.model;
  const modelOptions =
    savedModel && !CHATGPT_MODELS.some(({ value }) => value === savedModel)
      ? [...CHATGPT_MODELS, { value: savedModel, title: savedModel }]
      : CHATGPT_MODELS;

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={
        !preset
          ? "Create Saved Prompt"
          : duplicate
            ? "Duplicate Saved Prompt"
            : "Edit Saved Prompt"
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Prompt"
            icon={Icon.CheckCircle}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="e.g. Recent X Posts"
        defaultValue={
          preset && duplicate ? `${preset.name} (Copy)` : preset?.name
        }
        error={nameError}
        onBlur={(event) =>
          setNameError(event.target.value?.trim() ? undefined : "Enter a name")
        }
        onChange={() => setNameError(undefined)}
        autoFocus
      />
      <Form.TextArea
        id="template"
        title="Prompt Template"
        placeholder="Use named arguments such as {topic} and {language}."
        defaultValue={preset?.template}
        error={templateError}
        onBlur={(event) =>
          setTemplateError(
            event.target.value?.trim() ? undefined : "Enter a prompt template",
          )
        }
        onChange={() => setTemplateError(undefined)}
      />
      <Form.TextField
        id="hotkey"
        title="Hotkey"
        placeholder="e.g. ⌥X"
        info="Shown in the saved prompts list. Raycast doesn't let extensions read hotkeys, so assign the real one to this prompt's Quicklink in Raycast Settings and type the same keys here."
        defaultValue={duplicate ? undefined : preset?.hotkey}
        error={hotkeyError}
        onChange={() => setHotkeyError(undefined)}
      />
      <Form.Description
        title="Arguments"
        text="Every named placeholder, such as {topic}, becomes a field when you run this saved prompt. Repeated placeholders reuse the same value. {browser-url} is filled with the focused browser tab's URL instead (uses Ardia directly or the Raycast browser extension in other browsers)."
      />
      <Form.Separator />
      <Form.Dropdown
        id="browser"
        title="Browser"
        info="Opens this saved prompt's tabs in a specific browser. You need to be signed in to the chats there. Automatic sending works only in Chrome, Vivaldi, Brave, Ardia, or Edge."
        defaultValue={preset?.browser ?? ""}
      >
        <Form.Dropdown.Item title="Extension Default" value="" />
        {BROWSERS.map(({ value, title }) => (
          <Form.Dropdown.Item key={value} title={title} value={value} />
        ))}
      </Form.Dropdown>
      {AI_SERVICES.map((service) => (
        <Fragment key={service.id}>
          <Form.Dropdown
            id={service.id}
            title={service.name}
            info={
              service.id === "gemini"
                ? "Gemini can't take a prompt from its URL, so the prompt is typed and sent after the tab opens. Requires Ardia with its Command Line plugin on, or Chrome, Vivaldi, Brave, or Edge with Allow JavaScript from Apple Events enabled."
                : undefined
            }
            defaultValue={String(counts[service.id])}
          >
            {TAB_OPTIONS.map((count) => (
              <Form.Dropdown.Item
                key={count}
                title={
                  count === 0 ? "Off" : `${count} tab${count === 1 ? "" : "s"}`
                }
                value={String(count)}
              />
            ))}
          </Form.Dropdown>
          {service.id === "chatgpt" ? (
            <>
              <Form.Dropdown
                id="chatgptModel"
                title="ChatGPT Model"
                info="Selects the model in ChatGPT. Default keeps the model you used last."
                defaultValue={savedModel ?? ""}
              >
                <Form.Dropdown.Item title="Default" value="" />
                {modelOptions.map(({ value, title }) => (
                  <Form.Dropdown.Item key={value} title={title} value={value} />
                ))}
              </Form.Dropdown>
              <Form.Dropdown
                id="chatgptReasoningEffort"
                title="ChatGPT Reasoning"
                info="Sets ChatGPT's reasoning level after the tab opens, then sends the prompt. Instant and Pro switch the model too, and any level overrides the model's Instant, Thinking, or Pro variant. Requires Ardia with its Command Line plugin on, or Chrome, Vivaldi, Brave, or Edge with Allow JavaScript from Apple Events enabled. If the level can't be set, the prompt is sent with ChatGPT's current level. Default keeps the current level and sends only when Auto-send ChatGPT prompts is on in the extension preferences."
                defaultValue={preset?.chatgpt?.reasoningEffort ?? ""}
              >
                <Form.Dropdown.Item
                  title="Default (keep current level)"
                  value=""
                />
                {CHATGPT_REASONING_EFFORTS.map(({ value, title }) => (
                  <Form.Dropdown.Item key={value} title={title} value={value} />
                ))}
              </Form.Dropdown>
              <Form.Checkbox
                id="chatgptTemporaryChat"
                label="Temporary chat"
                info="Opens ChatGPT in a temporary chat that stays out of your history."
                defaultValue={preset?.chatgpt?.temporaryChat ?? false}
              />
            </>
          ) : null}
          {service.id === "gemini" ? (
            <Form.Checkbox
              id="geminiDeepResearch"
              label="Deep research"
              info="Turns on Deep research before sending, so Gemini replies with a research plan for you to start. If it can't be turned on, the prompt is typed but not sent."
              defaultValue={preset?.gemini?.deepResearch ?? false}
            />
          ) : null}
        </Fragment>
      ))}
    </Form>
  );
}
