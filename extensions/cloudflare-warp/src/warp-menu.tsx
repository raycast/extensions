import {
  Clipboard,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { modes } from "./modes";
import { change, requestConnection } from "./lib";
import { connectionAction } from "./parse";
import { useStatus } from "./status";

async function launch(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showHUD(`Cannot open command · ${error instanceof Error ? error.message : String(error)}`);
  }
}

export default function Menu() {
  const { status, mode, rows, icon, loading, refresh } = useStatus();
  const tooltip = status === "Connected" && mode ? `WARP · Connected · ${mode.label}` : `WARP · ${status}`;
  const action = connectionAction(status);
  return (
    <MenuBarExtra icon={icon} tooltip={tooltip} isLoading={loading}>
      <MenuBarExtra.Item title={status} icon={icon} onAction={() => launch("warp-status")} />
      {action && (
        <MenuBarExtra.Item
          title={action === "connect" ? "Connect" : "Disconnect"}
          icon={Icon.Power}
          onAction={async () => {
            await requestConnection(action);
            await refresh();
          }}
        />
      )}
      <MenuBarExtra.Submenu title="Switch Mode" icon={Icon.Switch}>
        {[...modes].map(([argument, option]) => {
          const active = mode === option;
          return (
            <MenuBarExtra.Item
              key={argument}
              title={option.label}
              icon={{ source: active ? Icon.CheckCircle : Icon.CircleFilled, tintColor: option.color }}
              onAction={async () => {
                if (active) return;
                try {
                  await change("mode", argument);
                  await showHUD(`WARP mode · ${option.label}`);
                } catch (error) {
                  await showHUD(`Cannot switch mode · ${error instanceof Error ? error.message : String(error)}`);
                } finally {
                  await refresh();
                }
              }}
            />
          );
        })}
      </MenuBarExtra.Submenu>
      <MenuBarExtra.Section title="Connection">
        {rows
          .filter((row) =>
            ["Mode", "Preferred protocol", "Local IPv4", "Local IPv6", "DNS servers", "Reason"].includes(row.label),
          )
          .map(({ label, value }) => (
            <MenuBarExtra.Item
              key={label}
              title={label}
              subtitle={value}
              onAction={async () => {
                await Clipboard.copy(value);
                await showHUD(`Copied ${label}`);
              }}
            />
          ))}
        <MenuBarExtra.Item title="Status and Public IP…" icon={Icon.Globe} onAction={() => launch("warp-status")} />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Switch Virtual Network…" onAction={() => launch("switch-virtual-network")} />
        <MenuBarExtra.Item title="Switch MDM Profile…" onAction={() => launch("switch-mdm-profile")} />
        <MenuBarExtra.Item title="Browse WARP CLI…" icon={Icon.Terminal} onAction={() => launch("warp-cli")} />
        <MenuBarExtra.Item title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        <MenuBarExtra.Item title="Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
