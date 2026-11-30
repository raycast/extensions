import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { isMissingDependency } from "./lib/dependencies";
import { openCommand } from "./lib/launch";
import {
  ProxyStatus,
  getStatus,
  installRootCertificate,
  toggleProxy,
} from "./lib/mitm";

function render(status: ProxyStatus): string {
  const process = status.running ? `running (pid ${status.pid})` : "stopped";
  const route =
    status.interface && status.interface !== status.service
      ? ` · route via ${status.interface}`
      : "";
  // A port taken by something else is the one reason a start fails without an
  // error in this view, so it is named here instead of in the log.
  const listener =
    !status.running && status.listener
      ? ` · port ${status.port} held by ${status.listener}`
      : "";
  // The extension cannot tell whether macOS trusts the CA: that is a Keychain
  // setting, and reading it is exactly what extensions may not do.
  const rootCertificate = status.ca
    ? "generated — install it in Keychain Access to decrypt HTTPS"
    : "not generated yet";

  return [
    `### ${status.running ? "🟢 Intercepting" : "⚪️ Idle"}`,
    "",
    `**Process** ${process}${listener}`,
    "",
    `**Service** ${status.service ?? "unknown"}${route}`,
    "",
    `**Proxy** ${status.proxy ? "on" : "off"} · **HTTPS** ${status.https ? "on" : "off"}`,
    "",
    `**Root CA** ${rootCertificate}`,
    "",
    `**UI** ${status.ui}`,
    "",
    `**Password** ${status.password ? "••••••••" : "—"}`,
    "",
    `**Bypass** ${status.bypass.join(" ") || "—"}`,
  ].join("\n");
}

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(getStatus, [], {
    onError: (error) => {
      showFailureToast(error, { title: "Cannot read mitm status" });
    },
  });

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
    } catch (error) {
      showFailureToast(error, { title: "mitm failed" });
    }
    revalidate();
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={data ? render(data) : "No status."}
      actions={
        <ActionPanel>
          <Action
            title={data?.running ? "Stop" : "Start"}
            icon={Icon.Power}
            onAction={() => run(toggleProxy)}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
          {error && isMissingDependency(error) ? (
            <Action
              title="Set up MITM Proxy…"
              icon={Icon.Download}
              onAction={() =>
                openCommand("setup", "Could not open Set Up MITM Proxy")
              }
            />
          ) : null}
          <Action.OpenInBrowser
            title="Open Web UI"
            url={data?.ui ?? "http://127.0.0.1:8081/"}
          />
          {data?.password ? (
            <Action.CopyToClipboard
              title="Copy UI Password"
              content={data.password}
              concealed
            />
          ) : null}
          {data?.ca ? (
            <Action
              title="Install Root CA…"
              icon={Icon.LockUnlocked}
              onAction={() => run(installRootCertificate)}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
}
