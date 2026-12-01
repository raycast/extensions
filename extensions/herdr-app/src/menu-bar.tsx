import { Icon, MenuBarExtra, launchCommand, LaunchType } from "@raycast/api";
import { terminalRows, terminalTitle } from "./lib/model";
import { client, perform, useSnapshot } from "./lib/runtime";

export default function Command() {
  const { data, isLoading, error, revalidate } = useSnapshot(false);
  const agents = data ? terminalRows(data).filter((row) => row.app) : [];
  const attention = agents.filter((row) => ["blocked", "error", "done"].includes(row.status || ""));
  return (
    <MenuBarExtra
      icon={Icon.Terminal}
      title={attention.length ? String(attention.length) : undefined}
      tooltip={error ? error.message : `${agents.length} Herdr App agents · ${attention.length} need attention`}
      isLoading={isLoading}
    >
      {error && <MenuBarExtra.Item title="Cannot reach Herdr App" tooltip={error.message} />}
      {!error && !agents.length && <MenuBarExtra.Item title="No agents running" />}
      {agents.map((row) => (
        <MenuBarExtra.Item
          key={`${row.space.id}/${row.address}`}
          title={`${terminalTitle(row)} · ${row.status || "unknown"}`}
          subtitle={`${row.space.name} / ${row.tab.name}`}
          onAction={() => void perform("Focusing agent", () => client().focus(row))}
        />
      ))}
      <MenuBarExtra.Separator />
      <MenuBarExtra.Item
        title="Dashboard"
        icon={Icon.List}
        onAction={() => launchCommand({ name: "dashboard", type: LaunchType.UserInitiated })}
      />
      <MenuBarExtra.Item
        title="Revive Sessions"
        icon={Icon.ArrowClockwise}
        onAction={() => launchCommand({ name: "revive-sessions", type: LaunchType.UserInitiated })}
      />
      <MenuBarExtra.Item
        title="Open Herdr App"
        icon={Icon.AppWindow}
        onAction={() => void perform("Opening Herdr App", () => client().open())}
      />
      <MenuBarExtra.Item title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
    </MenuBarExtra>
  );
}
