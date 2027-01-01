import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  launchCommand,
  type LaunchProps,
  LaunchType,
  List,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { basename } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { useCallback, useEffect, useRef, useState } from "react";
import { listConfigFiles } from "./mise/config";
import { listInstalled, type InstalledTool, type InstalledVersion } from "./mise/installed";
import type { MiseLocation } from "./mise/locate";
import { uninstall, upgrade } from "./mise/operations";
import { INACTIVE_FLAG_SINCE } from "./mise/outdated";
import { listRemote } from "./mise/remote";
import {
  readToolRequest,
  removedBackendTools,
  switchToGithub,
  UBI_GUIDE,
  UBI_REMOVED_IN,
  ubiRemoved,
  type RemovedBackendTool,
} from "./mise/removed";
import { atLeast } from "./mise/version";
import { miseCommandLine } from "./terminal/script";
import { addGloballyTo, InstallTargetDropdown, UseGloballyIn, useInstallTarget } from "./ui/InstallTarget";
import { LoadError, loadErrorInView } from "./ui/LoadError";
import { MissingMise } from "./ui/MissingMise";
import { readPreferences, upgradeOptions, type MisePreferences } from "./ui/preferences";
import { RunInTerminalAction } from "./ui/runInTerminal";
import { runOperation } from "./ui/runOperation";
import { useMise } from "./ui/useMise";

type LaunchContext = { upgrade?: string };

export default function Command(props: LaunchProps<{ launchContext?: LaunchContext }>) {
  const mise = useMise();
  if (mise.status === "loading") return <List isLoading searchBarPlaceholder="Search installed tools" />;
  if (mise.status === "missing") return <MissingMise searched={mise.searched} />;
  return <InstalledTools location={mise.location} upgradeOnLaunch={props.launchContext?.upgrade} />;
}

function InstalledTools({ location, upgradeOnLaunch }: { location: MiseLocation; upgradeOnLaunch?: string }) {
  const installed = useCachedPromise(listInstalled, [location], loadErrorInView);
  const configs = useCachedPromise(listConfigFiles, [location], { execute: ubiRemoved(location) });
  const [prefs] = useState(readPreferences);
  const [showDetail, setShowDetail] = useState(false);
  const launchHandled = useRef(false);
  const afterUpgrade = useCallback(() => {
    installed.revalidate();
    refreshOutdated();
  }, [installed.revalidate]);

  useEffect(() => {
    if (!upgradeOnLaunch || launchHandled.current) return;
    launchHandled.current = true;
    const op = upgrade(upgradeOnLaunch === "all" ? undefined : upgradeOnLaunch, upgradeOptions(prefs, location));
    runOperation(location, op, afterUpgrade);
  }, [location, upgradeOnLaunch, afterUpgrade, prefs]);

  const tools = installed.data ?? [];
  const activeTools = tools.filter((tool) => tool.versions.some((v) => v.active));
  const inactiveTools = tools.filter((tool) => !tool.versions.some((v) => v.active));
  const loading = installed.isLoading || (ubiRemoved(location) && configs.isLoading);
  const loadError = !installed.data && installed.error;
  const removedTools = !loadError && ubiRemoved(location) ? removedBackendTools(configs.data ?? []) : [];
  const afterSwitch = () => {
    configs.revalidate();
    installed.revalidate();
  };

  const renderItem = (tool: InstalledTool) => (
    <ToolItem
      key={tool.name}
      tool={tool}
      location={location}
      prefs={prefs}
      revalidate={installed.revalidate}
      afterUpgrade={afterUpgrade}
      onToggleDetail={() => setShowDetail((value) => !value)}
    />
  );

  return (
    <List isLoading={loading} isShowingDetail={showDetail} searchBarPlaceholder="Search installed tools">
      {loadError ? (
        <LoadError error={loadError} retry={installed.revalidate} />
      ) : (
        !loading && (
          <List.EmptyView icon={Icon.Box} title="No installed tools" description="Add one from Search Tools" />
        )
      )}
      {removedTools.length > 0 && (
        <List.Section title="Needs Attention" subtitle={String(removedTools.length)}>
          {removedTools.map((tool) => (
            <RemovedBackendItem
              key={`${tool.configFile}:${tool.name}`}
              tool={tool}
              location={location}
              onSwitched={afterSwitch}
            />
          ))}
        </List.Section>
      )}
      <List.Section title="Active" subtitle={String(activeTools.length)}>
        {activeTools.map(renderItem)}
      </List.Section>
      {prefs.showInactive && (
        <List.Section title="Inactive" subtitle={String(inactiveTools.length)}>
          {inactiveTools.map(renderItem)}
        </List.Section>
      )}
    </List>
  );
}

function refreshOutdated() {
  launchCommand({ name: "outdated-tools", type: LaunchType.Background }).catch(() => undefined);
}

function RemovedBackendItem({
  tool,
  location,
  onSwitched,
}: {
  tool: RemovedBackendTool;
  location: MiseLocation;
  onSwitched: () => void;
}) {
  const switchTool = async () => {
    let request;
    try {
      request = await readToolRequest(location, tool);
    } catch (error) {
      await showFailureToast(error, { title: `Reading ${tool.name} failed` });
      return;
    }
    if ("options" in request) {
      await showToast({
        style: Toast.Style.Failure,
        title: `${tool.name} sets options`,
        message: "ubi options don't map one to one onto github; move them by hand",
        primaryAction: { title: "Open Migration Guide", onAction: () => open(UBI_GUIDE) },
      });
      return;
    }
    const existing = "existing" in request;
    const confirmed = await confirmAlert({
      title: existing ? `Keep the existing ${tool.replacement}?` : `Switch ${tool.name} to ${tool.replacement}?`,
      message:
        "existing" in request
          ? `Remove only ${tool.name} from ${tool.configFile}. Keep ${tool.replacement}, its settings and all installed versions unchanged.`
          : `Installs ${tool.replacement}@${request.version} and removes ${tool.name} from ${basename(tool.configFile)}.`,
      primaryAction: { title: existing ? "Remove Old Request" : "Switch", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      if (!isDeepStrictEqual(request, await readToolRequest(location, tool)))
        throw new Error("The configured tools changed. Review the switch again.");
    } catch (error) {
      await showFailureToast(error, { title: `Rechecking ${tool.name} failed` });
      return;
    }
    await runOperation(location, switchToGithub(tool, request), onSwitched);
  };
  return (
    <List.Item
      title={tool.name}
      subtitle="ubi backend removed from mise"
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      accessories={[{ text: `use ${tool.replacement}` }, { tag: basename(tool.configFile) }]}
      detail={
        <List.Item.Detail
          markdown={[
            `# ${tool.name}`,
            "",
            `mise ${UBI_REMOVED_IN} removed the ubi backend, so mise no longer lists, installs or upgrades this tool.`,
            "",
            `If ${tool.replacement} already exists, you can keep it and remove just the obsolete request. Otherwise, **Switch to GitHub** adds \`${tool.replacement}\` with the same version to \`${tool.configFile}\` and removes \`${tool.name}\`.`,
          ].join("\n")}
        />
      }
      actions={
        <ActionPanel>
          <Action
            title={`Switch to ${tool.replacement}`}
            icon={Icon.Switch}
            style={Action.Style.Destructive}
            onAction={switchTool}
          />
          <Action.OpenInBrowser title="Open Migration Guide" url={UBI_GUIDE} />
          <Action.Open title="Open Config File" target={tool.configFile} />
        </ActionPanel>
      }
    />
  );
}

function shownVersion(tool: InstalledTool): InstalledVersion {
  return tool.versions.find((v) => v.active) ?? tool.versions[tool.versions.length - 1];
}

function ToolItem({
  tool,
  location,
  prefs,
  revalidate,
  afterUpgrade,
  onToggleDetail,
}: {
  tool: InstalledTool;
  location: MiseLocation;
  prefs: MisePreferences;
  revalidate: () => void;
  afterUpgrade: () => void;
  onToggleDetail: () => void;
}) {
  const shown = shownVersion(tool);
  const subtitle =
    shown.requestedVersion && shown.requestedVersion !== shown.version
      ? `${shown.requestedVersion} → ${shown.version}`
      : shown.version;
  const accessories: List.Item.Accessory[] = [];
  if (tool.versions.length > 1) accessories.push({ text: `${tool.versions.length} versions` });
  if (shown.source) accessories.push({ tag: basename(shown.source.path) });

  // Upgrade names this tool, so it needs --inactive even when Include inactive tools leaves it out of the checks.
  // A tool whose configured version is missing goes without: --inactive would install the latest version as well.
  const inactive =
    !shown.active && !tool.missing && (prefs.includeInactive || atLeast(location.version, INACTIVE_FLAG_SINCE));
  const upgradeOp = upgrade(tool.name, upgradeOptions(prefs, location, inactive));
  const confirmUninstall = async (v: InstalledVersion) => {
    const unuse =
      prefs.uninstallRemovesConfig && v.source && v.requestedVersion
        ? { configFile: v.source.path, requested: v.requestedVersion }
        : undefined;
    const confirmed = await confirmAlert({
      title: `Uninstall ${tool.name}@${v.version}?`,
      message: unuse ? `Also removes ${tool.name} from ${basename(unuse.configFile)}` : undefined,
      primaryAction: { title: "Uninstall", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) await runOperation(location, uninstall(tool.name, v.version, { unuse }), revalidate);
  };

  return (
    <List.Item
      title={tool.name}
      subtitle={subtitle}
      keywords={tool.versions.map((v) => v.version)}
      accessories={accessories}
      detail={<List.Item.Detail markdown={detailMarkdown(tool)} />}
      actions={
        <ActionPanel>
          <Action.Push
            title="Set Global Version…"
            icon={Icon.Pin}
            target={<VersionPicker location={location} tool={tool} jobs={prefs.jobs} onChanged={revalidate} />}
          />
          <Action
            title="Upgrade"
            icon={Icon.ArrowUp}
            onAction={() => runOperation(location, upgradeOp, afterUpgrade)}
          />
          <RunInTerminalAction command={miseCommandLine(location, upgradeOp)} />
          <ActionPanel.Submenu
            title="Uninstall Version…"
            icon={Icon.Trash}
            shortcut={{ modifiers: ["ctrl"], key: "x" }}
          >
            {tool.versions.map((v) => (
              <Action
                key={v.version}
                title={v.version}
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => confirmUninstall(v)}
              />
            ))}
          </ActionPanel.Submenu>
          <Action.ShowInFinder path={shown.installPath} />
          <Action.CopyToClipboard title="Copy Install Path" content={shown.installPath} />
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

function detailMarkdown(tool: InstalledTool): string {
  const lines = tool.versions.flatMap((v) => {
    const requested = v.requestedVersion ? ` — requested ${v.requestedVersion}` : "";
    const entry = [`- ${v.version}${v.active ? " (active)" : ""}${requested}`, `  - \`${v.installPath}\``];
    if (v.source) entry.push(`  - from \`${v.source.path}\``);
    return entry;
  });
  return [`# ${tool.name}`, "", ...lines].join("\n");
}

function VersionPicker({
  location,
  tool,
  jobs,
  onChanged,
}: {
  location: MiseLocation;
  tool: InstalledTool;
  jobs: number | undefined;
  onChanged: () => void;
}) {
  const remote = useCachedPromise(listRemote, [location, tool.name], loadErrorInView);
  const install = useInstallTarget(location);
  const { pop } = useNavigation();
  const installedByVersion = new Map(tool.versions.map((v) => [v.version, v]));
  const versions = [...(remote.data ?? [])].reverse();

  const useVersion = (version: string, configFile: string) => addGloballyTo(tool.name, version, { configFile, jobs });
  const setGlobal = async (version: string, configFile: string) => {
    await runOperation(location, useVersion(version, configFile), onChanged);
    pop();
  };

  return (
    <List
      isLoading={remote.isLoading}
      navigationTitle={`Set Global Version — ${tool.name}`}
      searchBarPlaceholder={`Search ${tool.name} versions`}
      searchBarAccessory={
        install.isLoading ? null : (
          <InstallTargetDropdown files={install.files} failed={install.failed} onChange={install.setTarget} />
        )
      }
    >
      {remote.error && !remote.data ? (
        <LoadError error={remote.error} retry={remote.revalidate} />
      ) : (
        !remote.isLoading && <List.EmptyView icon={Icon.MagnifyingGlass} title="No versions match" />
      )}
      {versions.map((v) => {
        const present = installedByVersion.get(v.version);
        const accessories: List.Item.Accessory[] = [];
        if (present?.active) accessories.push({ tag: "active" });
        if (v.createdAt) accessories.push({ text: v.createdAt.slice(0, 10) });
        return (
          <List.Item
            key={v.version}
            title={v.version}
            icon={present ? Icon.CheckCircle : Icon.Circle}
            accessories={accessories}
            actions={
              <ActionPanel>
                <Action
                  title="Set as Global Version"
                  icon={Icon.Pin}
                  onAction={() => setGlobal(v.version, install.target)}
                />
                <UseGloballyIn files={install.files} onSelect={(configFile) => setGlobal(v.version, configFile)} />
                <RunInTerminalAction command={miseCommandLine(location, useVersion(v.version, install.target))} />
                {v.releaseUrl && <Action.OpenInBrowser title="Open Release Notes" url={v.releaseUrl} />}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
