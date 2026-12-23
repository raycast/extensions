import {
  Cache,
  Clipboard,
  environment,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  showHUD,
  MenuBarExtra,
  openExtensionPreferences,
} from "@raycast/api";
import { getRomanDateOptions, formatCivilDate } from "./lib/preferences";
import { useState } from "react";
import { toRomanDate, today } from "./lib/roman-calendar";

const cache = new Cache();
const HIDDEN_KEY = "menu-bar-hidden";

/**
 * Whether the user removed the Roman date from the menu bar. Running the command again from Root Search
 * (a user-initiated launch) shows it again; background refreshes keep it hidden.
 */
function initiallyHidden(): boolean {
  if (environment.launchType === LaunchType.UserInitiated) {
    cache.remove(HIDDEN_KEY);
    return false;
  }
  return cache.get(HIDDEN_KEY) === "true";
}

export default function Command() {
  const [hidden, setHidden] = useState(initiallyHidden);
  const { menuBarFormat } = getPreferenceValues<Preferences.MenuBar>();

  if (hidden) return null;

  async function hide() {
    // Background refreshes read this flag and render nothing, so the date stays hidden even if the redraw below fails.
    cache.set(HIDDEN_KEY, "true");
    let message = "Roman date removed from the menu bar. Run “Roman Date in Menu Bar” to show it again.";
    try {
      // Raycast rejects a command launching itself, so ask Copy Today’s Roman Date to redraw the menu bar now.
      await launchCommand({ name: "copy-today", type: LaunchType.Background, context: { refreshMenuBar: true } });
    } catch {
      message = "The Roman date will leave the menu bar at its next refresh, within 10 minutes.";
    }
    await showHUD(message);
    // Last, because rendering nothing can unload this command.
    setHidden(true);
  }

  const result = toRomanDate(today(), getRomanDateOptions());
  const title =
    menuBarFormat === "icon"
      ? undefined
      : menuBarFormat === "capitals"
        ? result.capitals[1]
        : menuBarFormat === "abbreviatedYear"
          ? `${result.abbreviated} ${result.yearAbbreviated}`
          : result.abbreviated;

  return (
    <MenuBarExtra
      icon={menuBarFormat === "icon" ? "icon.png" : undefined}
      title={title}
      tooltip={result.full.join(", ")}
    >
      <MenuBarExtra.Section title={formatCivilDate(result.civil, true)}>
        <MenuBarExtra.Item
          title={`${result.abbreviated} ${result.yearAbbreviated}`}
          onAction={() => Clipboard.copy(`${result.abbreviated} ${result.yearAbbreviated}`)}
        />
        <MenuBarExtra.Item
          title={result.capitals.join("  ")}
          onAction={() => Clipboard.copy(result.capitals.join("\n"))}
        />
        <MenuBarExtra.Item title={result.full.join(", ")} onAction={() => Clipboard.copy(result.full.join("\n"))} />
        <MenuBarExtra.Item
          title={result.translation.join(", ")}
          onAction={() => Clipboard.copy(result.translation.join(", "))}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Convert Another Date…"
          icon={Icon.Calendar}
          onAction={() =>
            launchCommand({ name: "convert-to-roman", type: LaunchType.UserInitiated }).catch(() =>
              showHUD("Could not open the command"),
            )
          }
        />
        <MenuBarExtra.Item
          title="Convert from Roman Date…"
          icon={Icon.ArrowCounterClockwise}
          onAction={() =>
            launchCommand({ name: "convert-from-roman", type: LaunchType.UserInitiated }).catch(() =>
              showHUD("Could not open the command"),
            )
          }
        />
        <MenuBarExtra.Item title="Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
        <MenuBarExtra.Item title="Remove from Menu Bar" icon={Icon.EyeDisabled} onAction={hide} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
