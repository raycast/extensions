import {
  Cache,
  Clipboard,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  showHUD,
  MenuBarExtra,
  openExtensionPreferences,
} from "@raycast/api";
import { getRomanDateOptions, formatCivilDate } from "./lib/preferences";
import { toRomanDate, today } from "./lib/roman-calendar";

// An earlier version had a "Remove from Menu Bar" item that stored this flag. It could report success while the date stayed,
// so it was removed in favor of Raycast's own "Deactivate Menu Bar Item". Clear the flag so nobody stays hidden.
new Cache().remove("menu-bar-hidden");

export default function Command() {
  const { menuBarFormat } = getPreferenceValues<Preferences.MenuBar>();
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
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
