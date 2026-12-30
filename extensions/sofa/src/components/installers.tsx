import { Action, ActionPanel, Icon } from "@raycast/api";
import { formatBytes } from "../sofa/format";
import { Installer } from "../sofa/types";

function label(installer: Installer): string {
  const file = installer.kind === "IPSW" ? "IPSW" : "InstallAssistant.pkg";
  const details = [installer.build, formatBytes(installer.size)].filter(Boolean).join(", ");
  return `${file} ${installer.version}${details ? ` (${details})` : ""}`;
}

/** Download and copy actions for macOS installers, straight from Apple's CDN. */
export function InstallerActions(props: { installers: Installer[] }) {
  if (props.installers.length === 0) return null;
  return (
    <ActionPanel.Section title="macOS Installers">
      <ActionPanel.Submenu title="Download Installer…" icon={Icon.Download} shortcut={{ modifiers: ["cmd"], key: "d" }}>
        {props.installers.map((installer) => (
          <Action.OpenInBrowser key={installer.url} title={label(installer)} icon={Icon.Download} url={installer.url} />
        ))}
      </ActionPanel.Submenu>
      <ActionPanel.Submenu
        title="Copy Installer URL…"
        icon={Icon.Link}
        shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
      >
        {props.installers.map((installer) => (
          <Action.CopyToClipboard key={installer.url} title={label(installer)} content={installer.url} />
        ))}
      </ActionPanel.Submenu>
    </ActionPanel.Section>
  );
}
