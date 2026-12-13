import type { CleanupResult } from "./browser-integration-cleanup";
import { hasFirefoxCompanionUpdate, type FirefoxCompanionRelease } from "./browsers/companion-release";
import { geckoConfig, type GeckoBrowserId } from "./browsers/gecko-config";
import type { ZenBridgeAction, ZenBridgeStatus } from "./browsers/zen-workspace-files";

export interface IntegrationStatus {
  installed: boolean;
  registered: boolean;
  connected: boolean;
  versions: string[];
  release: FirefoxCompanionRelease | null;
  bridge?: ZenBridgeStatus;
}

interface SetupState {
  browserId: GeckoBrowserId;
  data?: IntegrationStatus;
  cleanup?: Pick<CleanupResult, "message" | "error">;
  isLoading?: boolean;
  isBusy?: boolean;
  error?: unknown;
}

export type SetupAction =
  | { kind: "companion" | "helper" | "check" | "manage" | "remove"; title: string }
  | { kind: "bridge"; title: string; action: ZenBridgeAction };

function connectionState(data: IntegrationStatus | undefined, appName: string, canOfferCompanion: boolean) {
  if (!data) return { status: "Checking connection…", hint: "" };
  if (data.connected) {
    if (!data.installed)
      return {
        status: `Connected for this ${appName} session. Repair the local helper before restarting ${appName}.`,
        hint: "",
        repair: true,
      };
    const versions = [...new Set(data.versions)].join(", ");
    return { status: `Connected${versions ? ` — companion ${versions}` : ""}.`, hint: "" };
  }
  if (data.installed)
    return {
      status: "Not connected.",
      repair: true,
      hint: "Click the companion's toolbar button, then check the connection.",
    };
  if (data.registered)
    return { status: "Local helper needs repair.", repair: true, hint: "Choose Repair Local Helper to reconnect." };
  let hint = "";
  if (!data.release) hint = "A signed companion download is not available yet.";
  else if (canOfferCompanion) hint = `Choose Enable ${appName} Integration, then confirm installation in ${appName}.`;
  return { status: "Not enabled.", hint, prepare: true };
}

const bridgeTitles = {
  install: "Install Workspace Bridge",
  update: "Update Workspace Bridge",
  remove: "Remove Workspace Bridge",
};

function bridgeState(
  status: ZenBridgeStatus,
  connected: boolean,
): {
  text: string;
  action?: "install" | "update";
  removable?: boolean;
} {
  switch (status) {
    case "conflict":
      return { text: "**Setup blocked.** Zen has a conflicting AutoConfig setup or an unmanaged file." };
    case "removal-only":
      return {
        text: "**Update blocked.** Check Zen’s AutoConfig and App Hopper files. You can still remove the bridge with ⌘K.",
        removable: true,
      };
    case "unavailable":
      return {
        text: "**Could not verify the bridge.** Check the Zen installation and App Hopper files, then press ⌘R.",
      };
    case "installed":
      return {
        text: connected
          ? "**Installed.** Restart Zen after bridge changes to search other Spaces with the sidebar hidden."
          : "**Installed.** Connect the companion to search other Spaces with the sidebar hidden.",
        removable: true,
      };
    default: {
      const action = status === "missing" ? "install" : "update";
      const label = { missing: "Not installed", incomplete: "Incomplete", outdated: "Update available" }[status];
      return {
        action,
        removable: status !== "missing",
        text: [
          `**${label}.** To search other Spaces with the sidebar hidden, ${connected ? "" : "connect the companion, "}choose **${bridgeTitles[action]}** (⌘K) and restart Zen.`,
          "This changes Zen.app and disables the AutoConfig sandbox. To search without the bridge, show Zen’s sidebar (⌥⌘S in Compact Mode).",
        ].join("\n\n"),
      };
    }
  }
}

function companionAction(
  data: IntegrationStatus | undefined,
  appName: string,
  update: boolean,
): SetupAction | undefined {
  if (!data?.release) return;
  if (update) return { kind: "companion", title: `Update ${appName} Companion` };
  if (data.versions.length && !data.versions.includes(data.release.version)) return;
  const title = data.connected ? `Reinstall ${appName} Companion` : `Enable ${appName} Integration`;
  return { kind: "companion", title };
}

export function firefoxSetup({ browserId, data, cleanup, isLoading, isBusy, error }: SetupState) {
  const { appName } = geckoConfig(browserId);
  const update = data?.release && hasFirefoxCompanionUpdate(data.versions, data.release) ? data.release : null;
  const companion = companionAction(data, appName, !!update);
  const connection = connectionState(data, appName, !!companion && !update);
  const bridge = browserId === "zen" && data?.bridge ? bridgeState(data.bridge, data.connected) : undefined;
  const markdown = [
    `# ${appName} Integration`,
    error
      ? `Could not check integration: ${error instanceof Error ? error.message : String(error)}`
      : connection.status,
    cleanup ? cleanup.message : !error && connection.hint,
    cleanup && `For ${appName} profiles that were offline, open about:addons to remove App Hopper Companion.`,
    !error && !cleanup && update && `Companion ${update.version} is available. Choose Update ${appName} Companion.`,
    !error && !cleanup && bridge && `## Workspace Bridge\n\n${bridge.text}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const canConfigure = !cleanup && !isLoading && !isBusy && !error;
  const bridgeAction: SetupAction | undefined = bridge?.action
    ? { kind: "bridge", action: bridge.action, title: bridgeTitles[bridge.action] }
    : undefined;
  const bridgeFirst = browserId === "zen" && data?.connected && !update;
  const primary = bridgeFirst ? bridgeAction : companion;
  const secondary = bridgeFirst ? companion : bridgeAction;
  const actions: SetupAction[] = [];
  if (canConfigure && primary) actions.push(primary);
  if (canConfigure && browserId === "zen" && connection.prepare)
    actions.push({ kind: "helper", title: "Prepare Local Helper" });
  actions.push({ kind: "check", title: "Check Connection" });
  if (canConfigure && secondary) actions.push(secondary);
  if (canConfigure && connection.repair) actions.push({ kind: "helper", title: "Repair Local Helper" });
  actions.push({ kind: "manage", title: `Manage ${appName} Companion` });
  if (canConfigure && bridge?.removable) actions.push({ kind: "bridge", action: "remove", title: bridgeTitles.remove });
  if (!isBusy && (!cleanup || cleanup.error)) actions.push({ kind: "remove", title: `Remove ${appName} Integration` });
  return { markdown, actions };
}
