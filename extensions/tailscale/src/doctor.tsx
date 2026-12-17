import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Image,
  Keyboard,
  type LaunchProps,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { logger } from "@chrismessina/raycast-logger";
import { type ReactNode, useEffect, useState } from "react";
import { appBundleFor, type CliLocation, detectCliPath, resolveCli, tailscale } from "./lib/cli";
import { errorMessage, firstLine, InvalidPathError, NotRunningError } from "./lib/cli-errors";
import { type DoctorLaunchContext, showFailure } from "./lib/errors";
import {
  APP_STORE_URL,
  DOWNLOAD_URL,
  findHomebrew,
  installCommand,
  installInTerminal,
  startServiceCommand,
} from "./lib/install";
import { connectAndWait, connectionLabel, getRawStatus, isOnline } from "./lib/tailscale";
import type { BackendState, StatusResponse } from "./lib/types";

type CliState =
  | ({ kind: "found"; version?: string } & CliLocation)
  | { kind: "missing" }
  | { kind: "bad-preference"; configured: string; detected?: string };

type Report = { cli: CliState; status?: StatusResponse; statusError?: unknown };

const log = logger.child("[Doctor]");

const INSTALL_POLL_MS = 2_000;
const INSTALL_POLL_LIMIT_MS = 15 * 60_000;

async function loadReport(): Promise<Report> {
  const report = await buildReport();
  log.info("Doctor report", { report: reportText(report) });
  return report;
}

async function buildReport(): Promise<Report> {
  let location: CliLocation;
  try {
    location = resolveCli();
  } catch (error) {
    if (error instanceof InvalidPathError) {
      return { cli: { kind: "bad-preference", configured: error.path, detected: detectCliPath() } };
    }
    return { cli: { kind: "missing" } };
  }
  log.debug("Resolved Tailscale CLI", location);
  const [version, status] = await Promise.allSettled([tailscale(["version"]), getRawStatus(false)]);
  return {
    cli: {
      kind: "found",
      ...location,
      version: version.status === "fulfilled" ? firstLine(version.value) : undefined,
    },
    status: status.status === "fulfilled" ? status.value : undefined,
    statusError: status.status === "rejected" ? status.reason : undefined,
  };
}

function cliLine(cli: CliState): string {
  switch (cli.kind) {
    case "found": {
      const source = cli.source === "preference" ? "from preferences" : "detected";
      return `Tailscale CLI: ${cli.path} (${source}), ${cli.version ?? "version unknown"}`;
    }
    case "missing":
      return "Tailscale CLI: not found";
    case "bad-preference":
      return `Tailscale CLI: preference points to missing ${cli.configured}${cli.detected ? `; found ${cli.detected}` : ""}`;
  }
}

/** Omits addresses and the tailnet name; Tailscale’s own warning and error text is included as-is. */
function reportText({ cli, status, statusError }: Report): string {
  const lines = [cliLine(cli)];
  if (status) lines.push(`Backend state: ${status.BackendState}`);
  if (statusError) lines.push(`Status error: ${errorMessage(statusError)}`);
  for (const warning of status?.Health ?? []) lines.push(`Health: ${warning}`);
  return lines.join("\n");
}

const ok = { source: Icon.CheckCircle, tintColor: Color.Green };
const bad = { source: Icon.XMarkCircle, tintColor: Color.Red };
const warn = { source: Icon.Warning, tintColor: Color.Orange };

const STATE_SUBTITLES: Partial<Record<BackendState, string>> = {
  Running: "Tailscale is on, but this device is offline",
  Stopped: "Tailscale is running but not connected",
  NeedsLogin: "Log in from the Tailscale app",
  NeedsMachineAuth: "An admin needs to approve this device",
  InUseOtherUser: "Another user on this Mac is using Tailscale",
};

type Row = { icon: Image.ImageLike; title: string; subtitle?: string; actions?: ReactNode };

export function DoctorView({ failure }: { failure?: DoctorLaunchContext["failure"] }) {
  const { data: report, isLoading, revalidate } = usePromise(loadReport, []);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!installing) return;
    const started = performance.now();
    const timer = setInterval(() => {
      const found = detectCliPath();
      if (found) {
        log.info("Tailscale CLI appeared after install", { path: found });
        setInstalling(false);
        revalidate();
        showToast({
          style: Toast.Style.Success,
          title: "Tailscale installed",
          message: "Open Tailscale to finish setup",
        });
      } else if (performance.now() - started > INSTALL_POLL_LIMIT_MS) {
        log.warn("Stopped waiting for the install to finish");
        setInstalling(false);
      }
    }, INSTALL_POLL_MS);
    return () => clearInterval(timer);
  }, [installing]);

  const common = (
    <ActionPanel.Section>
      <Action
        title="Check Again"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      {report && <Action.CopyToClipboard title="Copy Doctor Report" content={reportText(report)} />}
    </ActionPanel.Section>
  );

  const appBundle = appBundleFor(report?.cli.kind === "found" ? report.cli.path : undefined);
  const openApp = appBundle && <Action.Open title="Open Tailscale" icon={Icon.AppWindow} target={appBundle} />;

  async function startInstall(brew: string) {
    try {
      log.info("Starting Homebrew install in Terminal", { command: installCommand(brew) });
      await installInTerminal(brew);
      setInstalling(true);
    } catch (error) {
      await showFailure(error, "Couldn’t open Terminal");
    }
  }

  async function connect() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Connecting" });
    try {
      const { MagicDNSSuffix } = await connectAndWait();
      toast.style = Toast.Style.Success;
      toast.title = `Connected on ${MagicDNSSuffix}`;
      revalidate();
    } catch (error) {
      await showFailure(error, "Couldn’t connect");
    }
  }

  function cliItem(cli: CliState) {
    if (cli.kind === "found") {
      return (
        <List.Item
          icon={ok}
          title="Tailscale CLI"
          subtitle={cli.path}
          accessories={[
            { text: cli.source === "preference" ? "From preferences" : "Detected" },
            ...(cli.version ? [{ tag: cli.version }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action.ShowInFinder path={cli.path} />
              <Action.CopyToClipboard title="Copy Path" content={cli.path} />
              {common}
            </ActionPanel>
          }
        />
      );
    }
    if (cli.kind === "bad-preference") {
      return (
        <List.Item
          icon={bad}
          title="Tailscale CLI Path is invalid"
          subtitle={cli.configured}
          accessories={cli.detected ? [{ text: `Found at ${cli.detected}` }] : []}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              {cli.detected && <Action.CopyToClipboard title="Copy Detected Path" content={cli.detected} />}
              {common}
            </ActionPanel>
          }
        />
      );
    }
    const brew = findHomebrew();
    return (
      <List.Item
        icon={installing ? { source: Icon.Download, tintColor: Color.Blue } : bad}
        title={installing ? "Installing Tailscale…" : "Tailscale isn’t installed"}
        subtitle={installing ? "Finish the install in Terminal" : "Install the Tailscale app to get the CLI"}
        actions={
          <ActionPanel>
            {brew && <Action title="Install with Homebrew" icon={Icon.Terminal} onAction={() => startInstall(brew)} />}
            {brew && <Action.CopyToClipboard title="Copy Install Command" content={installCommand(brew)} />}
            <Action.OpenInBrowser title="Download from Tailscale" url={DOWNLOAD_URL} />
            <Action.Open title="Open in App Store" target={APP_STORE_URL} icon={Icon.AppWindowGrid3x3} />
            {common}
          </ActionPanel>
        }
      />
    );
  }

  function connectionRow({ status, statusError }: Report): Row {
    if (statusError instanceof NotRunningError) {
      return openApp
        ? { icon: bad, title: "Tailscale isn’t running", subtitle: "Open Tailscale to start it", actions: openApp }
        : {
            icon: bad,
            title: "Tailscale isn’t running",
            subtitle: "Start the Tailscale service in Terminal",
            actions: <Action.CopyToClipboard title="Copy Start Command" content={startServiceCommand()} />,
          };
    }
    if (statusError || !status) {
      return {
        icon: warn,
        title: "Couldn’t read Tailscale’s status",
        subtitle: firstLine(errorMessage(statusError)),
        actions: <Action.CopyToClipboard title="Copy Error" content={errorMessage(statusError)} />,
      };
    }
    const state = status.BackendState;
    if (isOnline(status)) {
      const tailnet = status.CurrentTailnet?.Name;
      return {
        icon: ok,
        title: tailnet ? `Connected to ${tailnet}` : "Connected",
        subtitle: [status.Self?.HostName, status.Self?.TailscaleIPs?.[0]].filter(Boolean).join(" · "),
      };
    }
    return {
      icon: warn,
      title: connectionLabel(status),
      subtitle: STATE_SUBTITLES[state] ?? state,
      actions: stateActions(state),
    };
  }

  function stateActions(state: BackendState): ReactNode {
    switch (state) {
      case "Stopped":
        return <Action title="Connect" icon={Icon.Plug} onAction={connect} />;
      case "NeedsLogin":
        return openApp;
      default:
        return undefined;
    }
  }

  function connectionItem(report: Report) {
    const { icon, title, subtitle, actions } = connectionRow(report);
    return (
      <List.Item
        icon={icon}
        title={title}
        subtitle={subtitle}
        actions={
          <ActionPanel>
            {actions}
            {common}
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List isLoading={isLoading || installing} searchBarPlaceholder="Search checks...">
      {failure && (
        <List.Section title="Last Error">
          <List.Item
            icon={bad}
            title={failure.title}
            subtitle={firstLine(failure.message)}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard
                  title="Copy Error"
                  content={failure.message}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                {common}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {report && (
        <>
          <List.Section title="Install">{cliItem(report.cli)}</List.Section>
          {report.cli.kind === "found" && <List.Section title="Connection">{connectionItem(report)}</List.Section>}
          {!!report.status?.Health?.length && (
            <List.Section title="Health">
              {report.status.Health.map((warning) => (
                <List.Item
                  key={warning}
                  icon={warn}
                  title={warning}
                  actions={
                    <ActionPanel>
                      <Action.CopyToClipboard title="Copy Warning" content={warning} />
                      {common}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}

export default function Doctor({ launchContext }: LaunchProps<{ launchContext: DoctorLaunchContext }>) {
  return <DoctorView failure={launchContext?.failure} />;
}
