import { Form } from "@raycast/api";
import { loadModelCatalogSync } from "../config/providers";
import { getEffectivePrompt, isTranslateCommand } from "../lib/command-prompt";
import { RETENTION_VALUES, isConversationRetention } from "../lib/conversation";
import { getSharedCounterpartTitle } from "../storage/commands";
import type { ConversationCommand, ConversationRetention, ManagedCommand, PromptCommand } from "../types";

export interface FieldOption {
  value: string;
  title: string;
}

export type FieldControl = "dropdown" | "textfield" | "textarea" | "model" | "description";

/** Single ordered field definition shared by EditCommandForm and CommandDetail. */
export interface FieldDescriptor<T extends ManagedCommand = ManagedCommand> {
  key: string;
  title: string;
  control: FieldControl;
  /** "markdown" renders under the prompt heading in Detail; "metadata" renders as a bottom label. */
  detail: "markdown" | "metadata" | "none";
  options?: FieldOption[];
  info?: string;
  placeholder?: string;
  defaultValue?: string;
  /** Value shown in Detail metadata; undefined hides the row. */
  detailValue?: string;
  /** Text shown in Edit for description controls. */
  descriptionText?: string;
  /** Parse this field's form value into a type-safe update of the command. */
  apply?(values: Form.Values, current: T): T;
  /** Optional validation error; blocks saving when non-empty. */
  validate?(values: Form.Values, current: T): string | undefined;
}

const OFF_ON_OPTIONS: FieldOption[] = [
  { value: "off", title: "Off" },
  { value: "on", title: "On" },
];

function autoCopyField<T extends ManagedCommand>(command: T): FieldDescriptor<T> | null {
  if (command.kind === "quick") return null;
  const on = command.autoCopyResult === true;
  return {
    key: "autoCopyResult",
    title: "Auto Copy Result",
    control: "dropdown",
    detail: "metadata",
    options: OFF_ON_OPTIONS,
    defaultValue: on ? "on" : "off",
    detailValue: on ? "On" : "Off",
    info: "When enabled, each generated result is copied to the clipboard automatically.",
    apply: (values, current) => ({ ...current, autoCopyResult: (values.autoCopyResult as string) === "on" }),
  };
}

function getConversationFields(command: ConversationCommand): FieldDescriptor<ConversationCommand>[] {
  const defaultViewTitles: Record<ConversationCommand["defaultView"], string> = {
    last: "Last used",
    list: "All Chats",
    detail: "Single Chat",
  };
  const launchTitles: Record<ConversationCommand["launchMode"], string> = {
    last: "Last used",
    new: "New Chat",
  };
  const promptTitles: Record<ConversationCommand["promptMode"], string> = {
    new: "New Chat",
    last: "Last used",
  };
  const retentionTitles: Record<ConversationRetention, string> = {
    "7d": "7 days",
    "30d": "30 days",
    "90d": "90 days",
    never: "Never",
  };
  const includeSelection = command.includeSelection === true;
  const fields: FieldDescriptor<ConversationCommand>[] = [
    {
      key: "includeSelection",
      title: "Include Selected Text",
      control: "dropdown",
      detail: "metadata",
      options: OFF_ON_OPTIONS,
      defaultValue: includeSelection ? "on" : "off",
      detailValue: includeSelection ? "On" : "Off",
      info: "When enabled, launching Ask AI with a question in the argument bar also attaches the selected text (if any). Launching Ask AI without a question never reads the selection.",
      apply: (values, current) => ({ ...current, includeSelection: (values.includeSelection as string) === "on" }),
    },
  ];
  const autoCopy = autoCopyField(command);
  if (autoCopy) fields.push(autoCopy);
  fields.push(
    {
      key: "defaultView",
      title: "Default Layout",
      control: "dropdown",
      detail: "metadata",
      options: [
        { value: "last", title: defaultViewTitles.last },
        { value: "list", title: defaultViewTitles.list },
        { value: "detail", title: defaultViewTitles.detail },
      ],
      defaultValue: command.defaultView,
      detailValue: defaultViewTitles[command.defaultView],
      info: "Which layout opens on start.",
      apply: (values, current) => ({
        ...current,
        defaultView: (values.defaultView as ConversationCommand["defaultView"]) ?? current.defaultView,
      }),
    },
    {
      key: "launchMode",
      title: "Launch Behavior",
      control: "dropdown",
      detail: "metadata",
      options: [
        { value: "last", title: launchTitles.last },
        { value: "new", title: launchTitles.new },
      ],
      defaultValue: command.launchMode,
      detailValue: launchTitles[command.launchMode],
      info: "Conversation to open when launched without a question.",
      apply: (values, current) => ({
        ...current,
        launchMode: (values.launchMode as ConversationCommand["launchMode"]) ?? current.launchMode,
      }),
    },
    {
      key: "promptMode",
      title: "Question Launch Behavior",
      control: "dropdown",
      detail: "metadata",
      options: [
        { value: "new", title: promptTitles.new },
        { value: "last", title: promptTitles.last },
      ],
      defaultValue: command.promptMode,
      detailValue: promptTitles[command.promptMode],
      info: "Conversation to use when launched with a question.",
      apply: (values, current) => ({
        ...current,
        promptMode: (values.promptMode as ConversationCommand["promptMode"]) ?? current.promptMode,
      }),
    },
    {
      key: "retention",
      title: "Conversation Retention",
      control: "dropdown",
      detail: "metadata",
      options: RETENTION_VALUES.map((value) => ({ value, title: retentionTitles[value] })),
      defaultValue: command.retention ?? "never",
      detailValue: retentionTitles[command.retention ?? "never"],
      info: "On launch, Ask AI deletes conversations not updated within this period. Never keeps all conversations. Usage statistics are not affected.",
      apply: (values, current) => ({
        ...current,
        retention: isConversationRetention(values.retention) ? values.retention : (current.retention ?? "never"),
      }),
    },
  );
  return fields;
}

function getPromptFields(command: PromptCommand): FieldDescriptor<PromptCommand>[] {
  const specificKey = command.modelMode === "specific" ? command.modelKey : undefined;
  // Avoid a synchronous YAML read on every row when Auto mode needs no model lookup.
  const model = specificKey
    ? (() => {
        const catalog = loadModelCatalogSync();
        return catalog.status === "ready" ? catalog.models.find((m) => m.key === specificKey) : undefined;
      })()
    : undefined;
  const sharedWith = getSharedCounterpartTitle(command.id);
  const fields: FieldDescriptor<PromptCommand>[] = [
    {
      key: "model",
      title: "Model",
      control: "model",
      detail: "metadata",
      defaultValue: specificKey ?? "auto",
      detailValue: specificKey ? (model?.modelName ?? specificKey) : "Auto",
      info: "Auto tries models in order until one works; or pick a specific model.",
      apply: (values, current) => {
        const selected = values.model as string;
        return {
          ...current,
          modelMode: selected === "auto" ? "auto" : "specific",
          modelKey: selected === "auto" ? undefined : selected,
        };
      },
    },
  ];

  if (isTranslateCommand(command)) {
    const firstLang = command.defaults?.firstLang?.trim();
    const secondLang = command.defaults?.secondLang?.trim();
    fields.push(
      {
        key: "firstLang",
        title: "Primary Language",
        control: "textfield",
        detail: "metadata",
        defaultValue: command.defaults?.firstLang ?? "",
        detailValue: firstLang || undefined,
        placeholder: "e.g. English",
        info: "Set the target languages here, not in the prompt below. Text in this language translates to the secondary language.",
        apply: (values, current) => ({
          ...current,
          defaults: { ...current.defaults, firstLang: (values.firstLang as string) || undefined },
        }),
      },
      {
        key: "secondLang",
        title: "Secondary Language",
        control: "textfield",
        detail: "metadata",
        defaultValue: command.defaults?.secondLang ?? "",
        detailValue: secondLang || undefined,
        placeholder: "Optional",
        info: "Optional. When set, text in this language translates to the primary language. Leave empty for one-way translation into the primary language.",
        apply: (values, current) => ({
          ...current,
          defaults: { ...current.defaults, secondLang: (values.secondLang as string) || undefined },
        }),
      },
    );
  }

  fields.push({
    key: "prompt",
    title: "Prompt",
    control: "textarea",
    detail: "markdown",
    defaultValue: command.prompt,
    // Translate shows the effective composed system prompt; other commands show their prompt.
    detailValue: getEffectivePrompt(command),
    placeholder: isTranslateCommand(command)
      ? "Optional extra requirements, e.g. keep it formal"
      : "Describe how the AI should handle the selected text",
    info: isTranslateCommand(command)
      ? "Optional. Added on top of the built-in translation instruction. The selected text is sent separately. Do not specify a target language here — use the fields above."
      : "Required. Instruction for the AI. The selected text is sent separately at runtime.",
    validate: isTranslateCommand(command)
      ? undefined
      : (values) => (String(values.prompt ?? "").trim() ? undefined : "Enter a prompt for this command."),
    apply: (values, current) => ({ ...current, prompt: (values.prompt as string) ?? "" }),
  });

  const autoCopy = autoCopyField(command);
  if (autoCopy) fields.push(autoCopy);

  if (sharedWith) {
    fields.push({
      key: "shared",
      title: "Config",
      control: "description",
      detail: "metadata",
      detailValue: `Shared with ${sharedWith}`,
      descriptionText: `Config: Shared with ${sharedWith}`,
    });
  }

  return fields;
}

/** Overloads keep each branch's field descriptors precisely typed for apply/validate. */
export function getCommandFields(command: ConversationCommand): FieldDescriptor<ConversationCommand>[];
export function getCommandFields(command: PromptCommand): FieldDescriptor<PromptCommand>[];
export function getCommandFields(command: ManagedCommand): FieldDescriptor<ManagedCommand>[];
export function getCommandFields(command: ManagedCommand): FieldDescriptor<ManagedCommand>[] {
  return command.kind === "conversation" ? getConversationFields(command) : getPromptFields(command);
}
