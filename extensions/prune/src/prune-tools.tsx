import { Action, ActionPanel, Detail, Icon, List, openExtensionPreferences, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { OpenPruneScreen, usePruneAppAvailable, type AppRoute } from "./app-link";
import { runText } from "./report";

type Tool = { title: string; note: string; route: AppRoute; report?: string[] };
const developer: Tool[] = [
  { title: "Project Dependencies", note: "Review node_modules", route: "projects" },
  { title: "Build Artifacts", note: "Review .next and other build output", route: "build-artifacts" },
  { title: "Xcode", note: "Review DerivedData, device files and simulators", route: "xcode" },
  { title: "Docker", note: "Review Docker cleanup separately", route: "docker" },
  { title: "Package Caches", note: "Review npm, pnpm, Yarn, Homebrew and more", route: "packages" },
  { title: "Local Dev Servers", note: "Manage processes and ports", route: "dev-servers" },
];
const storage: Tool[] = [
  { title: "Disk Map", note: "Open the interactive treemap", route: "space" },
  { title: "Large Files", note: "Browse the largest files", route: "large-files" },
  { title: "System Data", note: "Review system storage and snapshots", route: "system-data" },
  { title: "Cleanup Rules", note: "View schedules and edit them in Prune", route: "rules", report: ["rules", "list"] },
  {
    title: "Never Clean This",
    note: "Review excluded items and folders",
    route: "exclusions",
    report: ["ignore", "list"],
  },
];
const system: Tool[] = [
  {
    title: "Keyboard Clean, Keep Awake and Quick Tools",
    note: "Also: memory, external disks, and Empty Trash",
    route: "quick-tools",
  },
  {
    title: "Maintenance",
    note: "Review available maintenance tasks",
    route: "maintenance",
    report: ["optimize", "--dry-run"],
  },
  {
    title: "Security Check",
    note: "Review system protections and findings",
    route: "security",
    report: ["security", "--dry-run"],
  },
  { title: "Login Items", note: "Review what starts at login", route: "login-items", report: ["login-items"] },
  { title: "Menu Bar and Widgets", note: "Customize the Prune menu bar", route: "menu-bar" },
  { title: "Permissions", note: "Check Prune.app permissions", route: "permissions" },
];

export default function Command() {
  const appAvailable = usePruneAppAvailable();
  function section(title: string, tools: Tool[]) {
    const visible = tools.filter((tool) => tool.report || appAvailable);
    return visible.length > 0 ? (
      <List.Section title={title}>
        {visible.map((tool) => (
          <ToolRow key={tool.route} tool={tool} appAvailable={appAvailable === true} />
        ))}
      </List.Section>
    ) : null;
  }
  return (
    <List navigationTitle="Prune Tools" searchBarPlaceholder="Find a Prune tool">
      {section("Developer", developer)}
      {section("Storage", storage)}
      {section("System", system)}
      {appAvailable === false && (
        <List.Section title="Optional Prune App">
          <List.Item
            title="Connect Prune.app"
            subtitle="Unlock Disk Map, Quick Tools, and settings links"
            icon={Icon.AppWindow}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="View Prune App" url="https://prune.gh0styx.com/" />
                <Action title="Configure Prune App Path" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
    </List>
  );
}

function ToolRow({ tool, appAvailable }: { tool: Tool; appAvailable: boolean }) {
  return (
    <List.Item
      title={tool.title}
      subtitle={tool.note}
      icon={tool.report ? Icon.Document : Icon.AppWindow}
      accessories={[{ text: tool.report ? "Report" : "Prune App" }]}
      actions={
        <ActionPanel>
          {tool.report && (
            <Action.Push title="View Report" target={<ToolReport tool={tool} appAvailable={appAvailable} />} />
          )}
          {appAvailable && <OpenPruneScreen route={tool.route} />}
        </ActionPanel>
      }
    />
  );
}

function ToolReport({ tool, appAvailable }: { tool: Tool; appAvailable: boolean }) {
  const [data, setData] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!tool.report) return;
    const controller = new AbortController();
    void runText(tool.report, controller.signal).then(
      (output) => {
        if (!controller.signal.aborted) setData(output.trim());
      },
      (cause: Error) => {
        if (!controller.signal.aborted) {
          setError(cause.message);
          void showToast({ style: Toast.Style.Failure, title: "Could Not Load Report", message: cause.message });
        }
      },
    );
    return () => controller.abort();
  }, [tool]);
  const fence = "~".repeat(Math.max(3, ...Array.from((data ?? "").matchAll(/~+/g), (match) => match[0].length + 1)));
  return (
    <Detail
      navigationTitle={tool.title}
      isLoading={data === undefined && !error}
      markdown={
        data ? fence + "\n" + data + "\n" + fence : error ? "The report could not be loaded." : "Reading report…"
      }
      actions={
        <ActionPanel>
          {appAvailable && <OpenPruneScreen route={tool.route} />}
          {data && <Action.CopyToClipboard title="Copy Report" content={data} />}
        </ActionPanel>
      }
    />
  );
}
