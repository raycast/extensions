import { type PasswordDraft, type PasswordType } from "./types";

const SHARED_SETTING_IDS = ["password", "type", "profile", "size"] as const;

export function visibleSettingIds(type: PasswordType): readonly string[] {
  if (type === "memorable") {
    return [...SHARED_SETTING_IDS, "capitalize", "full-words", "separator"];
  }
  if (type === "pin") {
    return [...SHARED_SETTING_IDS];
  }
  return [...SHARED_SETTING_IDS, "uppercase", "lowercase", "numbers", "symbols", "advanced"];
}

export function showsAdvancedSettings(type: PasswordType): boolean {
  return type === "random";
}

export function showsCustomSymbols(type: PasswordType, symbolsEnabled: boolean): boolean {
  return type === "random" && symbolsEnabled;
}

export function selectPasswordType(draft: PasswordDraft, type: PasswordType): PasswordDraft {
  if (draft.type === type) {
    return draft;
  }
  return { ...draft, type };
}

export function selectionAfterModeChange(currentId: string, type: PasswordType): string {
  return visibleSettingIds(type).includes(currentId) ? currentId : "type";
}
