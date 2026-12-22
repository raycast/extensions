import { Icon, LaunchType, MenuBarExtra, launchCommand } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { loadHotkeys, shortcutRows } from "./hotkeys";

async function openMap(shortcutId?: string) {
  try {
    await launchCommand({
      name: "view-hotkeys-map",
      type: LaunchType.UserInitiated,
      context: shortcutId ? { shortcutId } : undefined,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open hotkeys map" });
  }
}

export default function Command() {
  const { data, isLoading, error } = usePromise(loadHotkeys, []);
  const rows = data && !data.starter ? shortcutRows(data) : [];
  const aliases = rows.filter((row) => !row.hotkey);
  return (
    <MenuBarExtra
      icon="app-icon.png"
      tooltip="Raycast Hotkeys Map"
      isLoading={isLoading}
    >
      <MenuBarExtra.Section>
        {(error || data?.fallbackWarning) && (
          <MenuBarExtra.Item
            title={
              error
                ? "Could not read the saved hotkeys"
                : (data?.fallbackWarning ?? "")
            }
            icon={Icon.Warning}
            onAction={() => openMap()}
          />
        )}
        <MenuBarExtra.Item
          title={
            data && !data.starter
              ? `View Hotkeys Map (${data.hotkeys.length})`
              : "View Hotkeys Map"
          }
          icon={Icon.Keyboard}
          onAction={() => openMap()}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {Object.entries(data?.groups || {}).map(([id, group]) => {
          const items = rows.filter((row) => row.hotkey?.group === id);
          return items.length ? (
            <MenuBarExtra.Submenu
              key={id}
              title={`${group.name} (${items.length})`}
              icon={Icon.Keyboard}
            >
              {items.map((item) => (
                <MenuBarExtra.Item
                  key={item.id}
                  title={`${item.title}  —  ${item.value}`}
                  onAction={() => openMap(item.id)}
                />
              ))}
            </MenuBarExtra.Submenu>
          ) : null;
        })}
        {aliases.length > 0 && (
          <MenuBarExtra.Submenu
            title={`Aliases (${aliases.length})`}
            icon={Icon.Terminal}
          >
            {aliases.map((item) => (
              <MenuBarExtra.Item
                key={item.id}
                title={`${item.value}  →  ${item.title}`}
                onAction={() => openMap(item.id)}
              />
            ))}
          </MenuBarExtra.Submenu>
        )}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
