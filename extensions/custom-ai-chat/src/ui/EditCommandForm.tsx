import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { loadModelCatalogSync } from "../config/providers";
import { groupModelsByProvider } from "../lib/model";
import { isTranslateCommand } from "../lib/command-prompt";
import type { ConversationCommand, PromptCommand, ManagedCommand } from "../types";

/** Shared header for every command. */
function CommandHeader({ command }: { command: ManagedCommand }) {
  return (
    <>
      <Form.Description title="Command" text={command.title} />
      <Form.Description title="Description" text={command.description} />
    </>
  );
}

/** Ask AI: launch and layout settings (moved from extension preferences). */
function ConversationFields({ command }: { command: ConversationCommand }) {
  return (
    <>
      <Form.Dropdown
        id="defaultView"
        title="Default Layout"
        defaultValue={command.defaultView}
        info="Which layout opens on start."
      >
        <Form.Dropdown.Item value="last" title="Last used" />
        <Form.Dropdown.Item value="list" title="All Chats" />
        <Form.Dropdown.Item value="detail" title="Single Chat" />
      </Form.Dropdown>
      <Form.Dropdown
        id="launchMode"
        title="Launch Behavior"
        defaultValue={command.launchMode}
        info="Conversation to open when launched without a question."
      >
        <Form.Dropdown.Item value="last" title="Last used" />
        <Form.Dropdown.Item value="new" title="New Chat" />
      </Form.Dropdown>
      <Form.Dropdown
        id="promptMode"
        title="Question Launch Behavior"
        defaultValue={command.promptMode}
        info="Conversation to use when launched with a question."
      >
        <Form.Dropdown.Item value="new" title="New Chat" />
        <Form.Dropdown.Item value="last" title="Last used" />
      </Form.Dropdown>
    </>
  );
}

/** Model picker for prompt commands. */
function ModelField({
  groups,
  selectedModel,
}: {
  groups: ReturnType<typeof groupModelsByProvider>;
  selectedModel: string;
}) {
  return (
    <Form.Dropdown
      id="model"
      title="Model"
      defaultValue={selectedModel}
      info="Auto tries models in order until one works; or pick a specific model"
    >
      <Form.Dropdown.Item value="auto" title="Auto" />
      {[...groups.entries()].map(([providerId, group]) => (
        <Form.Dropdown.Section key={providerId} title={group.name}>
          {group.models.map((model) => (
            <Form.Dropdown.Item key={model.key} value={model.key} title={model.modelName} />
          ))}
        </Form.Dropdown.Section>
      ))}
    </Form.Dropdown>
  );
}

/** Single-prompt field, used by Summarize and Explain. */
function FixedPromptFields({ command }: { command: PromptCommand }) {
  return (
    <Form.TextArea
      id="prompt"
      title="Prompt"
      defaultValue={command.prompt}
      placeholder="Describe how the AI should handle the selected text"
      info="Instruction for the AI. The selected text is sent separately at runtime."
    />
  );
}

/** Translate: prompt + first/second language used by the runtime rule. */
function TranslateFields({ command }: { command: PromptCommand }) {
  return (
    <>
      <Form.TextField
        id="firstLang"
        title="Primary language"
        defaultValue={command.defaults?.firstLang ?? ""}
        placeholder="e.g. English"
        info="Set the target languages here, not in the prompt below. Text in this language translates to the secondary language."
      />
      <Form.TextField
        id="secondLang"
        title="Secondary language"
        defaultValue={command.defaults?.secondLang ?? ""}
        placeholder="Optional"
        info="Optional. When set, text in this language translates to the primary language. Leave empty for one-way translation into the primary language."
      />
      <Form.TextArea
        id="prompt"
        title="Prompt"
        defaultValue={command.prompt}
        placeholder="Optional extra requirements, e.g. keep it formal"
        info="Optional. Added on top of the built-in translation instruction. The selected text is sent separately. Do not specify a target language here — use the fields above."
      />
    </>
  );
}

export function EditCommandForm({
  command,
  onSave,
}: {
  command: ManagedCommand;
  onSave: (updated: ManagedCommand) => void;
}) {
  const { pop } = useNavigation();
  const catalog = loadModelCatalogSync();
  const models = catalog.status === "ready" ? catalog.models : [];
  const groups = groupModelsByProvider(models);
  const selectedModel =
    command.kind !== "conversation" && command.modelMode === "specific" && command.modelKey ? command.modelKey : "auto";

  const handleSubmit = async (values: Form.Values) => {
    let updated: ManagedCommand;
    if (command.kind === "conversation") {
      updated = {
        ...command,
        defaultView: (values.defaultView as ConversationCommand["defaultView"]) ?? command.defaultView,
        launchMode: (values.launchMode as ConversationCommand["launchMode"]) ?? command.launchMode,
        promptMode: (values.promptMode as ConversationCommand["promptMode"]) ?? command.promptMode,
      };
    } else {
      const promptCommand: PromptCommand = command;
      const model = values.model as string;
      const modelMode = (model === "auto" ? "auto" : "specific") as "auto" | "specific";
      const modelKey = model === "auto" ? undefined : model;
      updated = {
        id: promptCommand.id,
        kind: promptCommand.kind,
        title: promptCommand.title,
        description: promptCommand.description,
        prompt: (values.prompt as string) ?? "",
        defaults: isTranslateCommand(promptCommand)
          ? {
              firstLang: (values.firstLang as string) || undefined,
              secondLang: (values.secondLang as string) || undefined,
            }
          : promptCommand.defaults,
        modelMode,
        modelKey,
      };
    }

    try {
      await onSave(updated);
      await showToast({ style: Toast.Style.Success, title: "Command saved" });
      pop();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to save command" });
    }
  };

  return (
    <Form
      navigationTitle={`Edit ${command.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <CommandHeader command={command} />
      {command.kind === "conversation" ? (
        <ConversationFields command={command} />
      ) : (
        <>
          <ModelField groups={groups} selectedModel={selectedModel} />
          {isTranslateCommand(command) ? (
            <TranslateFields command={command} />
          ) : (
            <FixedPromptFields command={command} />
          )}
          {isTranslateCommand(command) ? (
            <Form.Description text="Settings shared with the other Translate command." />
          ) : null}
        </>
      )}
    </Form>
  );
}
