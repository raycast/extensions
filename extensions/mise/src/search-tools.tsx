import { Action, ActionPanel, Alert, confirmAlert, Icon, type LaunchProps, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { parseBackendQuery, searchBackend, type Backend, type BackendResult } from "./mise/backends";
import type { ConfigFile } from "./mise/config";
import { listInstalled, type InstalledTool } from "./mise/installed";
import type { MiseLocation } from "./mise/locate";
import { backendKind, filterRegistry, listRegistry, type RegistryTool } from "./mise/registry";
import { remove } from "./mise/operations";
import { listRemote } from "./mise/remote";
import { ubiRemoved } from "./mise/removed";
import { miseCommandLine } from "./terminal/script";
import { docsUrl } from "./ui/docsUrl";
import { addGloballyTo, InstallTargetDropdown, UseGloballyIn, useInstallTarget } from "./ui/InstallTarget";
import { LoadError, loadErrorInView } from "./ui/LoadError";
import { MissingMise } from "./ui/MissingMise";
import { readPreferences } from "./ui/preferences";
import { RunInTerminalAction } from "./ui/runInTerminal";
import { runOperation } from "./ui/runOperation";
import { useDebounced } from "./ui/useDebounced";
import { useMise } from "./ui/useMise";

const PLACEHOLDER = "Search tools or npm:, cargo:, gem:…";
const REGISTRY_PREVIEW = 100;
const MATCH_LIMIT = 50;
const BACKEND_DEBOUNCE_MS = 250;

export default function Command(props: LaunchProps) {
  const mise = useMise();
  if (mise.status === "loading") return <List isLoading searchBarPlaceholder={PLACEHOLDER} />;
  if (mise.status === "missing") return <MissingMise searched={mise.searched} />;
  return <SearchTools location={mise.location} initialSearchText={props.fallbackText ?? ""} />;
}

function SearchTools({ location, initialSearchText }: { location: MiseLocation; initialSearchText: string }) {
  const registry = useCachedPromise(listRegistry, [location], loadErrorInView);
  const installed = useCachedPromise(listInstalled, [location]);
  const install = useInstallTarget(location);
  const [prefs] = useState(() => readPreferences<Preferences.SearchTools>());
  const [showDetail, setShowDetail] = useState(prefs.showDetails);
  const [searchText, setSearchText] = useState(initialSearchText);

  const backendQuery = parseBackendQuery(useDebounced(searchText, BACKEND_DEBOUNCE_MS), {
    ubiRemoved: ubiRemoved(location),
  });
  const abortable = useRef<AbortController>(null);
  const backend = useCachedPromise(
    (kind: Backend, query: string) =>
      searchBackend(kind, query, {
        fetch,
        listRemote: (spec, options) => listRemote(location, spec, options),
        signal: abortable.current?.signal,
      }),
    [backendQuery?.backend ?? "npm", backendQuery?.query ?? ""],
    { execute: backendQuery !== undefined, keepPreviousData: true, abortable },
  );

  const installedByName = new Map((installed.data ?? []).map((tool) => [tool.name, tool]));
  const tools = registry.data ?? [];
  const query = searchText.trim();
  const matches = query ? filterRegistry(tools, query, MATCH_LIMIT) : tools;
  const installedTools = matches.filter((tool) => installedByName.has(tool.short));
  const otherMatches = matches.filter((tool) => !installedByName.has(tool.short));
  const otherTools = query ? otherMatches : otherMatches.slice(0, REGISTRY_PREVIEW);
  const registrySubtitle =
    otherTools.length < otherMatches.length
      ? `${otherTools.length} of ${otherMatches.length}`
      : String(otherTools.length);
  // keepPreviousData holds the last query's packages through a failure; they don't match this one.
  const backendResults = backendQuery && !backend.error ? (backend.data ?? []) : [];
  const isLoading = registry.isLoading || installed.isLoading || backend.isLoading;

  const useGlobally = (spec: string, configFile: string) =>
    addGloballyTo(spec, undefined, { configFile, jobs: prefs.jobs });
  const installGlobally = (spec: string, configFile: string) =>
    runOperation(location, useGlobally(spec, configFile), installed.revalidate);
  const removeTool = async (tool: InstalledTool) => {
    const count = tool.versions.length;
    const configured = tool.versions.some((v) => v.source);
    const versions = `${count} installed version${count === 1 ? "" : "s"}`;
    const confirmed = await confirmAlert({
      title: `Remove ${tool.name}?`,
      message: configured
        ? `Removes ${tool.name} from your mise config and deletes ${versions}.`
        : `Deletes ${versions}.`,
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) await runOperation(location, remove(tool.name, { configured }), installed.revalidate);
  };
  const itemProps = (spec: string) => ({
    installed: installedByName.get(spec),
    showDetail,
    configFiles: install.files,
    onRemove: removeTool,
    onUseGlobally: () => installGlobally(spec, install.target),
    onUseGloballyIn: (configFile: string) => installGlobally(spec, configFile),
    terminalCommand: miseCommandLine(location, useGlobally(spec, install.target)),
    onToggleDetail: () => setShowDetail((value) => !value),
  });

  const renderRegistryTool = (tool: RegistryTool) => (
    <ToolItem
      key={tool.short}
      title={tool.short}
      description={tool.description}
      tag={backendKind(tool)}
      link={{ title: "Open Documentation", url: docsUrl(tool) }}
      markdown={registryMarkdown(tool)}
      {...itemProps(tool.short)}
    />
  );

  const renderBackendResult = (result: BackendResult) => (
    <ToolItem
      key={result.spec}
      title={result.spec}
      description={result.description}
      tag={result.backend}
      version={result.version}
      link={result.url ? { title: "Open Package Page", url: result.url } : undefined}
      markdown={backendMarkdown(result)}
      {...itemProps(result.spec)}
    />
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail}
      searchBarPlaceholder={PLACEHOLDER}
      searchBarAccessory={
        install.isLoading ? null : (
          <InstallTargetDropdown files={install.files} failed={install.failed} onChange={install.setTarget} />
        )
      }
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
      throttle
    >
      {registry.error && !registry.data ? (
        <LoadError error={registry.error} retry={registry.revalidate} />
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title={backendQuery ? `No ${backendQuery.backend} packages match` : "No tools match"}
            description={backendQuery ? "Check the package name" : "Try a bin name, an alias, or a backend prefix"}
          />
        )
      )}
      {backendQuery && (
        <List.Section
          title={
            backendQuery.replaces
              ? `${backendQuery.backend} results (mise removed ${backendQuery.replaces})`
              : `${backendQuery.backend} results`
          }
          subtitle={String(backendResults.length)}
        >
          {backendResults.map(renderBackendResult)}
        </List.Section>
      )}
      <List.Section title="Installed" subtitle={String(installedTools.length)}>
        {installedTools.map(renderRegistryTool)}
      </List.Section>
      <List.Section title="Registry" subtitle={registrySubtitle}>
        {otherTools.map(renderRegistryTool)}
      </List.Section>
    </List>
  );
}

function ToolItem({
  title,
  description,
  tag,
  version,
  link,
  markdown,
  installed,
  showDetail,
  configFiles,
  onRemove,
  onUseGlobally,
  onUseGloballyIn,
  terminalCommand,
  onToggleDetail,
}: {
  title: string;
  description: string;
  tag: string;
  version?: string;
  link: { title: string; url: string } | undefined;
  markdown: string;
  installed: InstalledTool | undefined;
  showDetail: boolean;
  configFiles: ConfigFile[];
  onRemove: (tool: InstalledTool) => void;
  onUseGlobally: () => void;
  onUseGloballyIn: (configFile: string) => void;
  terminalCommand: string;
  onToggleDetail: () => void;
}) {
  const accessories: List.Item.Accessory[] = [{ tag }];
  if (version) accessories.push({ text: version });
  if (installed)
    accessories.push({ text: installed.versions.map((v) => v.version).join(", "), icon: Icon.CheckCircle });

  return (
    <List.Item
      title={title}
      subtitle={showDetail || !description ? undefined : description}
      accessories={accessories}
      detail={<List.Item.Detail markdown={`${markdown}\n\n${installedMarkdown(installed)}`} />}
      actions={
        <ActionPanel>
          {installed && (
            <Action
              title={`Remove ${title}…`}
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={() => onRemove(installed)}
            />
          )}
          <Action title="Use Globally" icon={Icon.Plus} onAction={onUseGlobally} />
          <UseGloballyIn files={configFiles} onSelect={onUseGloballyIn} />
          <RunInTerminalAction command={terminalCommand} />
          {link && <Action.OpenInBrowser title={link.title} url={link.url} />}
          <Action.CopyToClipboard title="Copy Install Command" content={`mise use -g ${title}`} />
          <Action
            title="Toggle Details"
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd"], key: "i" }}
            onAction={onToggleDetail}
          />
        </ActionPanel>
      }
    />
  );
}

function registryMarkdown(tool: RegistryTool): string {
  const list = (items: string[]) => (items.length ? items.map((item) => `\`${item}\``).join(", ") : "—");
  return [
    `# ${tool.short}`,
    "",
    tool.description,
    "",
    `**Bins:** ${list(tool.bins)}`,
    "",
    `**Backends:** ${list(tool.backends)}`,
    "",
    `**Aliases:** ${list(tool.aliases)}`,
  ].join("\n");
}

function backendMarkdown(result: BackendResult): string {
  return [
    `# ${result.name}`,
    "",
    result.description || "—",
    "",
    `**Backend:** \`${result.backend}\``,
    "",
    `**Version:** ${result.version ?? "—"}`,
  ].join("\n");
}

function installedMarkdown(installed: InstalledTool | undefined): string {
  const versions = installed
    ? installed.versions.map((v) => `- ${v.version}${v.active ? " (active)" : ""}`).join("\n")
    : "Not installed";
  return ["## Installed", "", versions].join("\n");
}
