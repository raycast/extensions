import { Icon, launchCommand, LaunchType, MenuBarExtra, open, openExtensionPreferences, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { complete, openTask, WEB_URL } from "./actions";
import { loadToday } from "./data";

export default function Command() {
  const { data, isLoading, mutate, error } = useCachedPromise(loadToday);
  // Keeps the command running until the count is read again after a change.
  const [busy, setBusy] = useState(false);
  const left = (data ?? []).reduce((sum, section) => sum + section.rows.length, 0);

  return (
    <MenuBarExtra
      icon={{ source: { light: "menu-bar-icon.png", dark: "menu-bar-icon@dark.png" } }}
      title={left > 0 ? String(left) : undefined}
      tooltip={left === 1 ? "1 task left today" : `${left} tasks left today`}
      isLoading={isLoading || busy}
    >
      {error && !data ? <MenuBarExtra.Item title="Couldn't load today's tasks" icon={Icon.Warning} /> : null}
      {data?.length === 0 ? <MenuBarExtra.Item title="Nothing left for today" icon={Icon.CheckCircle} /> : null}
      {(data ?? []).map((section) => (
        <MenuBarExtra.Section key={section.title} title={section.title}>
          {section.rows.map((row) => (
            <MenuBarExtra.Item
              key={row.key}
              title={row.todo.title.length > 60 ? `${row.todo.title.slice(0, 59)}…` : row.todo.title}
              icon={Icon.Circle}
              tooltip="Hold ⌥ to complete"
              onAction={() => openTask(row)}
              alternate={
                <MenuBarExtra.Item
                  title={`Complete “${row.todo.title.length > 50 ? `${row.todo.title.slice(0, 49)}…` : row.todo.title}”`}
                  icon={Icon.CheckCircle}
                  onAction={async () => {
                    setBusy(true);
                    // Takes the task off the count at once, then reads today again.
                    await mutate(complete(row), {
                      optimisticUpdate: (sections) =>
                        sections
                          ?.map((section) => ({ ...section, rows: section.rows.filter((r) => r.key !== row.key) }))
                          .filter((section) => section.rows.length > 0),
                    });
                    setBusy(false);
                  }}
                />
              }
            />
          ))}
        </MenuBarExtra.Section>
      ))}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Add Task…"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => launchCommand({ name: "add-task", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Open Today"
          icon={Icon.AppWindow}
          onAction={() => launchCommand({ name: "today", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Open init.Tasks on the Web"
          icon={Icon.Globe}
          onAction={() => open(`${WEB_URL}/today`)}
        />
        <MenuBarExtra.Item title="Settings…" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
