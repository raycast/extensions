import { Shortcut, ShortcutModel } from "../interfaces";
import { getShorcutsJsonPath } from "../util";
import fs, { existsSync } from "fs";
import path from "path";
import { ReactNode } from "react";
import { UnknownError } from "../components";

type AppleScriptModifier = Shortcut["modifiers"][number];

// Shortcuts are only replayed through AppleScript, so this is macOS only, where Zen treats "accel" as Command.
const zenToAppleScriptKeyMod: Record<string, AppleScriptModifier> = {
  control: "control",
  alt: "option",
  shift: "shift",
  meta: "command",
  accel: "command",
};

type CustomKey = { key?: string; keycode?: string; modifiers?: string };

// Zen >= 1.24 no longer writes zen-keyboard-shortcuts.json. Workspace shortcuts default to
// Ctrl+1..Ctrl+9 and Ctrl+0, and customKeys.json only holds the ones the user changed in about:keyboard.
const ZEN_DEFAULT_WORKSPACE_SHORTCUTS = Array.from({ length: 10 }, (_, i) => ({
  id: `zen-workspace-switch-${i + 1}`,
  key: i === 9 ? "0" : String(i + 1),
  modifiers: "control",
}));

function readCustomKeys(profilePath: string): Record<string, CustomKey> {
  const customKeysPath = path.join(profilePath, "customKeys.json");
  // No file means nothing was customized. Any other read or parse error is surfaced to the user.
  if (!existsSync(customKeysPath)) return {};
  const parsed = JSON.parse(fs.readFileSync(customKeysPath, "utf8"));
  return parsed && typeof parsed === "object" ? parsed : {};
}

export function shortcutsFromCustomKeys(overrides: Record<string, CustomKey>): Shortcut[] {
  return ZEN_DEFAULT_WORKSPACE_SHORTCUTS.flatMap((def) => {
    const binding: CustomKey = overrides[def.id] ?? def;
    // No `key` means the shortcut was cleared or bound to a keycode (e.g. VK_F1), which we can't replay.
    if (typeof binding.key !== "string" || !binding.key) return [];
    return [
      {
        id: def.id,
        // AppleScript's `keystroke "A"` implies Shift, and customKeys.json stores letters in uppercase.
        key: binding.key.toLowerCase(),
        modifiers: (typeof binding.modifiers === "string" ? binding.modifiers : "")
          .split(",")
          .map((m) => zenToAppleScriptKeyMod[m.trim().toLowerCase()])
          .filter(Boolean),
      },
    ];
  });
}

export function useShortcuts(): { shortcuts: Shortcut[]; errorView: ReactNode } {
  const shortcutsPath = getShorcutsJsonPath();

  if (!existsSync(shortcutsPath)) {
    // A missing Zen install is reported by useListWorkspaces, which looks for the session file.
    try {
      return { shortcuts: shortcutsFromCustomKeys(readCustomKeys(path.dirname(shortcutsPath))), errorView: undefined };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { shortcuts: [], errorView: <UnknownError message={`Could not read customKeys.json: ${reason}`} /> };
    }
  }
  const file = fs.readFileSync(shortcutsPath, "utf8");
  const { shortcuts: shortcutModels } = JSON.parse(file) as { shortcuts: ShortcutModel[] };

  const shortcuts = shortcutModels
    .map((s) => {
      if (s.key) {
        const modifiers = [];
        for (const [key, value] of Object.entries(s.modifiers)) {
          if (value) {
            modifiers.push(zenToAppleScriptKeyMod[key]);
          }
        }

        return {
          id: s.id,
          key: s.key,
          modifiers,
        };
      }
    })
    .filter(Boolean) as Shortcut[];

  return { shortcuts, errorView: undefined };
}
