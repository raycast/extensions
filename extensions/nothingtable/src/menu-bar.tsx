import { Color, getPreferenceValues, Icon, Keyboard, MenuBarExtra, openExtensionPreferences } from "@raycast/api";
import { openApp, openConnection } from "./lib/app";
import { capitalize, ConnectionsError, readSections, subtitle, type Connection, type Section } from "./lib/connections";
import { plate } from "./lib/plate";

function shortcut(index: number): Keyboard.Shortcut | undefined {
  return index < 9 ? { modifiers: ["cmd"], key: String(index + 1) as Keyboard.KeyEquivalent } : undefined;
}

export default function MenuBar() {
  const { showSubtitleInMenuBar, menuBarSubtitle, monochromeIcon, defaultAction } =
    getPreferenceValues<Preferences.MenuBar>();
  let sections: Section[] = [];
  let error: string | null = null;
  try {
    sections = readSections();
  } catch (e) {
    error = e instanceof ConnectionsError ? e.message : String(e);
  }

  const line = (c: Connection, which: string) =>
    which === "environment" ? (c.environment ? capitalize(c.environment) : "") : subtitle(c);
  const other = menuBarSubtitle === "environment" ? "address" : "environment";
  // Click opens as the default action says; Option-click (the alternate) the other way.
  const newByDefault = defaultAction === "new";
  let n = 0;

  return (
    <MenuBarExtra
      icon={monochromeIcon ? { source: "mark.png", tintColor: Color.PrimaryText } : "icon.png"}
      tooltip="NothingTable connections"
    >
      {error && (
        <MenuBarExtra.Item title="Could not read the connections" icon={Icon.ExclamationMark} tooltip={error} />
      )}
      {sections.map((s) => (
        <MenuBarExtra.Section key={s.id ?? "ungrouped"} title={s.name ?? undefined}>
          {s.connections.map((c) => (
            <MenuBarExtra.Item
              key={c.id}
              icon={plate(c)}
              title={c.name}
              subtitle={showSubtitleInMenuBar ? line(c, menuBarSubtitle) : undefined}
              tooltip={subtitle(c)}
              shortcut={shortcut(n++)}
              onAction={() => openConnection(c.id, newByDefault)}
              alternate={
                <MenuBarExtra.Item
                  icon={plate(c)}
                  title={newByDefault ? `${c.name} (this window)` : `${c.name} (new window)`}
                  subtitle={showSubtitleInMenuBar ? line(c, other) : undefined}
                  onAction={() => openConnection(c.id, !newByDefault)}
                />
              }
            />
          ))}
        </MenuBarExtra.Section>
      ))}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open NothingTable"
          icon={Icon.AppWindow}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={openApp}
        />
        <MenuBarExtra.Item title="Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
