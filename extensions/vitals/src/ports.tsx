import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { VitalsError, measuredText } from "./lib/components";
import { appIcon, appPath, tint } from "./lib/look";
import { Port, Ports } from "./lib/types";
import { folderName, quitThroughVitals, showInVitals, tildePath, vitals } from "./lib/vitals";

/** Who can connect, as Vitals words it. */
const REACH: Record<string, { text: string; color: Color; tooltip: string }> = {
  linked: { text: "Linked device", color: Color.Blue, tooltip: "A device linked to this Mac can connect" },
  network: { text: "Open to network", color: Color.Orange, tooltip: "Other devices on your network can connect" },
};

/** The groups Vitals' Ports section sorts by, in its order. */
const SECTIONS: { key: string; title: string }[] = [
  { key: "project", title: "Projects" },
  { key: "idle_dev_server", title: "Idle dev servers" },
  { key: "container", title: "Containers" },
  { key: "homebrew_service", title: "Homebrew services" },
  { key: "app", title: "Apps" },
  { key: "macos", title: "macOS" },
  { key: "unknown", title: "Other" },
];

export default function PortsCommand() {
  const { data, isLoading, error, revalidate } = usePromise(() => vitals<Ports>(["ports"]));
  if (error && !data) {
    return (
      <List>
        <VitalsError error={error} onRetry={revalidate} />
      </List>
    );
  }
  const ports = data?.ports ?? [];
  const known = new Set(SECTIONS.map((s) => s.key));
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter by port, process, app or project">
      {SECTIONS.map((section) => {
        const rows = ports.filter((port) => (known.has(port.section ?? "") ? port.section : "unknown") === section.key);
        if (!rows.length) return null;
        return (
          <List.Section
            key={section.key}
            title={section.title}
            subtitle={section.key === "project" ? measuredText(data?.measured_seconds_ago) : undefined}
          >
            {rows.map((port) => (
              <PortItem key={`${port.port}-${port.pid}`} port={port} onChange={revalidate} />
            ))}
          </List.Section>
        );
      })}
      {data && !ports.length && (
        <List.EmptyView icon={Icon.Plug} title="Nothing is listening" description={data.note} />
      )}
    </List>
  );
}

function PortItem({ port, onChange }: { port: Port; onChange: () => void }) {
  // Only this Mac can connect to most ports: those carry no tag, so the ones others can reach stand out.
  const reach = REACH[port.reach ?? ""];
  const label = `${port.name ?? "process"} on :${port.port}`;
  return (
    <List.Item
      title={`:${port.port}`}
      subtitle={port.container ?? port.homebrew_service ?? port.name}
      icon={appIcon(
        port.app === "macOS" ? undefined : port.app,
        undefined,
        port.app === "macOS" ? Icon.Desktop : { source: Icon.Plug, tintColor: tint("network") },
      )}
      keywords={[
        String(port.port),
        port.name ?? "",
        port.app ?? "",
        folderName(port.project),
        port.container ?? "",
        port.image ?? "",
        port.homebrew_service ?? "",
      ]}
      accessories={[
        ...(port.project
          ? [{ text: folderName(port.project), icon: Icon.Folder, tooltip: tildePath(port.project) }]
          : []),
        ...(port.app && port.app !== port.name && !appPath(port.app) ? [{ text: port.app }] : []),
        ...(port.runs_as_root ? [{ tag: { value: "root", color: Color.Purple } }] : []),
        ...(reach ? [{ tag: { value: reach.text, color: reach.color }, tooltip: reach.tooltip }] : []),
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open in Browser" url={`http://localhost:${port.port}`} />
            <Action.CopyToClipboard title="Copy Address" content={`localhost:${port.port}`} />
            <Action.CopyToClipboard title="Copy Port" content={String(port.port)} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Stop"
              icon={Icon.Stop}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl"], key: "x" }}
              onAction={async () => {
                if (await quitThroughVitals({ port: port.port }, label)) onChange();
              }}
            />
            {port.app && (
              <Action title="Show App in Vitals" icon={Icon.AppWindow} onAction={() => showInVitals(port.app!)} />
            )}
            {port.project && <Action.ShowInFinder title="Show Project in Finder" path={port.project} />}
            {port.pid && <Action.CopyToClipboard title="Copy PID" content={String(port.pid)} />}
          </ActionPanel.Section>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onChange}
          />
        </ActionPanel>
      }
    />
  );
}
