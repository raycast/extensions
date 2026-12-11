import { createHash } from "node:crypto";
import {
  type Profile,
  type ChatConfig,
  completionURL,
  validateConfig,
  DEFAULT_PROFILE_ID,
} from "./model.ts";

export type PromptTemplate = {
  id: string;
  name: string;
  prompt: string;
  profileId?: string;
};
export type CredentialBinding = { endpoint: string; keyFingerprint: string };
export const commandNames = {
  chat: "Chat with AI",
  "ask-selected": "Ask Selected Text",
  summarize: "Summarize",
  translate: "Translate",
  rewrite: "Rewrite",
  "fix-writing": "Fix Writing",
  "custom-action": "Custom Action",
  "replace-selected": "Replace Selected Text",
} as const;
export type WorkflowMode = keyof typeof commandNames;
export const workflowModes = Object.keys(commandNames) as WorkflowMode[];
export type CommandModels = Partial<Record<WorkflowMode, string>>;

export function commandProfileId(
  settings: Settings,
  mode: WorkflowMode,
  template?: PromptTemplate,
): string {
  return (
    settings.commandModels?.[mode] ?? template?.profileId ?? DEFAULT_PROFILE_ID
  );
}

export type Settings = {
  commandModels?: CommandModels;
  version: 1;
  profiles: Profile[];
  templates: PromptTemplate[];
  defaultCredential?: CredentialBinding;
};

export function credentialBinding(
  config: ChatConfig,
): CredentialBinding | undefined {
  const key = config.apiKey?.trim();
  return key
    ? {
        endpoint: completionURL(config.endpoint),
        keyFingerprint: createHash("sha256").update(key).digest("hex"),
      }
    : undefined;
}

export function credentialBindingAction(
  previous: CredentialBinding | undefined,
  current: CredentialBinding | undefined,
): "keep" | "save" | "confirm" {
  // Keep the last binding when the key is blank so restoring it still checks its endpoint.
  if (!current) return "keep";
  if (previous?.keyFingerprint !== current.keyFingerprint) return "save";
  return previous.endpoint === current.endpoint ? "keep" : "confirm";
}
export const EMPTY_SETTINGS: Settings = {
  version: 1,
  profiles: [],
  templates: [],
};

export const BUILTIN_TEMPLATES: PromptTemplate[] = [
  {
    id: "summarize",
    name: "Summarize",
    prompt:
      "Summarize the supplied text accurately and concisely. Preserve key details and use the source language. Return only the summary.",
  },
  {
    id: "translate",
    name: "Translate",
    prompt:
      "Translate the supplied text into {{language}}. Preserve meaning, formatting, and tone. Return only the translation.",
  },
  {
    id: "rewrite",
    name: "Rewrite",
    prompt:
      "Rewrite the supplied text for clarity and natural phrasing without changing its meaning or language. Return only the revised text.",
  },
  {
    id: "fix-writing",
    name: "Fix Writing",
    prompt:
      "Correct spelling, grammar, and punctuation while preserving the original meaning, language, and formatting. Return only the corrected text.",
  },
];

export function resolveTemplates(settings: Settings): PromptTemplate[] {
  return [
    ...BUILTIN_TEMPLATES.map(
      (builtin) =>
        settings.templates.find((t) => t.id === builtin.id) ?? builtin,
    ),
    ...settings.templates.filter((t) => !isBuiltin(t.id)),
  ];
}

export function isBuiltin(id: string): boolean {
  return BUILTIN_TEMPLATES.some((template) => template.id === id);
}

export function templateInstructions(
  template: PromptTemplate,
  language: string,
): string {
  return template.prompt.replaceAll(
    "{{language}}",
    () => language.trim() || "English",
  );
}

export function validateProfile(profile: Profile): Profile {
  if (
    typeof profile.id !== "string" ||
    !profile.id.trim() ||
    typeof profile.name !== "string" ||
    !profile.name.trim()
  )
    throw new Error("Enter a valid profile name and ID.");
  validateConfig(profile);
  return profile;
}

export function validateTemplate(template: PromptTemplate): PromptTemplate {
  if (
    typeof template.id !== "string" ||
    !template.id.trim() ||
    typeof template.name !== "string" ||
    !template.name.trim() ||
    typeof template.prompt !== "string" ||
    !template.prompt.trim()
  )
    throw new Error("Enter a name and prompt instructions.");
  if (
    template.profileId !== undefined &&
    typeof template.profileId !== "string"
  )
    throw new Error("Invalid template profile.");
  return template;
}

export function decodeSettings(raw: string | undefined): Settings {
  if (!raw) return EMPTY_SETTINGS;
  let value: Settings;
  try {
    value = JSON.parse(raw) as Settings;
  } catch {
    throw new Error("Stored AI settings are not valid JSON.");
  }
  if (
    value?.version !== 1 ||
    !Array.isArray(value.profiles) ||
    !Array.isArray(value.templates)
  )
    throw new Error("Stored AI settings have an unsupported format.");
  if (
    value.defaultCredential !== undefined &&
    (!value.defaultCredential ||
      typeof value.defaultCredential.endpoint !== "string" ||
      typeof value.defaultCredential.keyFingerprint !== "string" ||
      !/^[a-f0-9]{64}$/.test(value.defaultCredential.keyFingerprint))
  )
    throw new Error("Stored default credential binding is invalid.");
  const profileIds = new Set<string>([DEFAULT_PROFILE_ID]);
  for (const profile of value.profiles) {
    if (
      !profile ||
      typeof profile.id !== "string" ||
      profileIds.has(profile.id)
    )
      throw new Error(
        "Stored model profiles contain an invalid or duplicate ID.",
      );
    validateProfile(profile);
    profileIds.add(profile.id);
  }
  if (
    value.commandModels !== undefined &&
    (!value.commandModels ||
      typeof value.commandModels !== "object" ||
      Array.isArray(value.commandModels) ||
      Object.entries(value.commandModels).some(
        ([mode, id]) =>
          !Object.hasOwn(commandNames, mode) || !profileIds.has(id),
      ))
  )
    throw new Error(
      "Stored command defaults contain an invalid command or a missing profile.",
    );
  const templateIds = new Set<string>();
  for (const template of value.templates) {
    if (
      !template ||
      typeof template.id !== "string" ||
      templateIds.has(template.id)
    )
      throw new Error(
        "Stored prompt templates contain an invalid or duplicate ID.",
      );
    validateTemplate(template);
    if (template.profileId !== undefined && !profileIds.has(template.profileId))
      throw new Error("Stored prompt template references a missing profile.");
    templateIds.add(template.id);
  }
  return value;
}

export function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item];
}

export function removeProfile(settings: Settings, id: string): Settings {
  if (Object.values(settings.commandModels ?? {}).includes(id))
    throw new Error(
      "Choose another model in Command Defaults before deleting this profile.",
    );
  if (settings.templates.some((template) => template.profileId === id))
    throw new Error(
      "Choose another model in the associated prompt templates before deleting this profile.",
    );
  return {
    ...settings,
    profiles: settings.profiles.filter((profile) => profile.id !== id),
  };
}
