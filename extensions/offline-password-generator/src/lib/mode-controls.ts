import { assertNever, isGeneratorMode } from "./modes";
import { type PasswordDraft, type GeneratorMode } from "./types";

const SHARED_SETTING_IDS = ["password", "type", "profile", "size"] as const;

export function visibleSettingIds(type: GeneratorMode): readonly string[] {
  if (!isGeneratorMode(type)) {
    throw new Error("Could not generate a password.");
  }
  switch (type) {
    case "memorable":
      return [...SHARED_SETTING_IDS, "capitalize", "full-words", "word-length", "separator"];
    case "pin":
      return [...SHARED_SETTING_IDS, "pin-pool", "pin-repeat"];
    case "pattern":
      return ["password", "type", "profile", "template", "preset", "pattern-ambiguous"];
    case "recovery":
      return [
        "type",
        "recovery-count",
        "recovery-groups",
        "recovery-length",
        "recovery-case",
        "recovery-separator",
        "recovery-unique",
      ];
    case "random":
      return [...SHARED_SETTING_IDS, "uppercase", "lowercase", "numbers", "symbols", "advanced"];
    default:
      return assertNever(type);
  }
}

export function showsAdvancedSettings(type: GeneratorMode): boolean {
  return type === "random";
}

export function showsCustomSymbols(type: GeneratorMode, symbolsEnabled: boolean): boolean {
  return type === "random" && symbolsEnabled;
}

export function selectPasswordType(draft: PasswordDraft, type: GeneratorMode): PasswordDraft {
  if (draft.type === type) {
    return draft;
  }
  return { ...draft, type };
}

export function selectionAfterModeChange(currentId: string, type: GeneratorMode): string {
  return visibleSettingIds(type).includes(currentId) ? currentId : "type";
}
