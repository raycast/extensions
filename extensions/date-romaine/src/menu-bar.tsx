import {
  Clipboard,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  openExtensionPreferences,
} from "@raycast/api";
import { getRomanDateOptions, t, formatCivilDate } from "./lib/preferences";
import { toRomanDate, today } from "./lib/roman-calendar";

export default function Command() {
  const { menuBarFormat } = getPreferenceValues<{ menuBarFormat?: string }>();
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
          title={t("Convert Another Date…", "Convertir une autre date…")}
          icon={Icon.Calendar}
          onAction={() => launchCommand({ name: "convert-to-roman", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title={t("Convert from Roman Date…", "Convertir une date romaine…")}
          icon={Icon.ArrowCounterClockwise}
          onAction={() => launchCommand({ name: "convert-from-roman", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item title={t("Preferences…", "Options…")} icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
