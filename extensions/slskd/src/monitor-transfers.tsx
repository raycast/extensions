import {
  Color,
  Icon,
  Keyboard,
  LaunchType,
  MenuBarExtra,
  Toast,
  launchCommand,
  open,
  showHUD,
  showToast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  SlskdError,
  connectServer,
  disconnectServer,
  getApplication,
  getTransferSummary,
  getTransfers,
  showError,
  webUiUrl,
} from "./api/client";
import type { Transfer } from "./api/types";
import { basename, formatBytes, formatRatio, formatSpeed } from "./lib/format";
import { computeStats } from "./lib/history";
import { categorize, flattenTransfers, totalSpeed } from "./lib/transfers";

const MAX_ITEMS = 5;

async function fetchStatus() {
  const now = new Date();
  const [application, downloads, uploads, summary] = await Promise.all([
    getApplication(),
    getTransfers("downloads"),
    getTransfers("uploads"),
    getTransferSummary(new Date(now.getTime() - 86_400_000), now),
  ]);
  return {
    application,
    downloads: flattenTransfers(downloads),
    uploads: flattenTransfers(uploads),
    summary,
  };
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchStatus, [], {
    // A failing background refresh shouldn't pop toasts every 30 seconds; the menu shows the error instead.
    onError: () => undefined,
  });

  const server = data?.application.server;
  const connected = !error && !!server?.isConnected && !!server?.isLoggedIn;
  const activeDownloads = data?.downloads.filter((t) => categorize(t) === "active") ?? [];
  const activeUploads = data?.uploads.filter((t) => categorize(t) === "active") ?? [];
  const downSpeed = data ? totalSpeed(data.downloads) : 0;
  const upSpeed = data ? totalSpeed(data.uploads) : 0;

  const title = error
    ? undefined
    : [downSpeed > 0 ? `↓ ${formatSpeed(downSpeed)}` : "", upSpeed > 0 ? `↑ ${formatSpeed(upSpeed)}` : ""]
        .filter(Boolean)
        .join(" ") || undefined;

  const icon =
    error || (data && !connected)
      ? { source: Icon.WifiDisabled, tintColor: Color.Red }
      : { source: "menu-bar-icon.png", tintColor: Color.PrimaryText };

  const stats = data ? computeStats(data.summary) : undefined;

  const setConnection = async (connect: boolean) => {
    try {
      await showToast({ style: Toast.Style.Animated, title: connect ? "Connecting…" : "Disconnecting…" });
      await (connect ? connectServer() : disconnectServer());
      await showHUD(connect ? "Connecting slskd to Soulseek" : "Disconnected slskd from Soulseek");
      revalidate();
    } catch (err) {
      await showError(err, connect ? "Couldn't connect" : "Couldn't disconnect");
    }
  };

  return (
    <MenuBarExtra icon={icon} title={title} tooltip="slskd" isLoading={isLoading}>
      {error ? (
        <MenuBarExtra.Section title="slskd">
          <MenuBarExtra.Item
            icon={{ source: Icon.Warning, tintColor: Color.Red }}
            title={error instanceof SlskdError && error.status === 0 ? "slskd Unreachable" : "Error"}
            subtitle={error.message}
            onAction={revalidate}
          />
        </MenuBarExtra.Section>
      ) : (
        data && (
          <MenuBarExtra.Section title="slskd">
            <MenuBarExtra.Item
              icon={{
                source: connected ? Icon.Wifi : Icon.WifiDisabled,
                tintColor: connected ? Color.Green : Color.Red,
              }}
              title={connected ? "Connected" : (server?.state ?? "Disconnected")}
              subtitle={data.application.user?.username}
            />
            {data.application.version?.current && (
              <MenuBarExtra.Item
                icon={Icon.Info}
                title={`Version ${data.application.version.current}`}
                subtitle={
                  data.application.version.isUpdateAvailable && data.application.version.latest
                    ? `Update available: ${data.application.version.latest}`
                    : undefined
                }
              />
            )}
          </MenuBarExtra.Section>
        )
      )}

      {data && !error && (
        <>
          <TransferSection title="Downloads" transfers={activeDownloads} kind="downloads" />
          <TransferSection title="Uploads" transfers={activeUploads} kind="uploads" />
          {stats && (
            <MenuBarExtra.Section title="Last 24 Hours">
              <MenuBarExtra.Item
                icon={Icon.LineChart}
                title={`↓ ${formatBytes(stats.downloadedBytes)}  ↑ ${formatBytes(stats.uploadedBytes)}`}
                subtitle={`ratio ${formatRatio(stats.shareRatio)}`}
                onAction={() => openCommand("transfer-history")}
              />
            </MenuBarExtra.Section>
          )}
        </>
      )}

      <MenuBarExtra.Section>
        {data && !error && (
          <MenuBarExtra.Item
            icon={connected ? Icon.Plug : Icon.Power}
            title={connected ? "Disconnect from Soulseek" : "Connect to Soulseek"}
            onAction={() => setConnection(!connected)}
          />
        )}
        <MenuBarExtra.Item
          icon={Icon.MagnifyingGlass}
          title="Search Soulseek"
          shortcut={{ modifiers: ["cmd"], key: "f" }}
          onAction={() => openCommand("search-soulseek")}
        />
        <MenuBarExtra.Item
          icon={Icon.List}
          title="Show Transfers"
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => openCommand("show-transfers")}
        />
        <MenuBarExtra.Item
          icon={Icon.LineChart}
          title="Transfer History"
          shortcut={{ modifiers: ["cmd"], key: "h" }}
          onAction={() => openCommand("transfer-history")}
        />
        <MenuBarExtra.Item
          icon={Icon.Globe}
          title="Open Web Interface"
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => open(webUiUrl())}
        />
        <MenuBarExtra.Item
          icon={Icon.ArrowClockwise}
          title="Refresh"
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

function TransferSection(props: { title: string; transfers: Transfer[]; kind: "downloads" | "uploads" }) {
  const { title, transfers, kind } = props;
  if (transfers.length === 0) {
    return (
      <MenuBarExtra.Section title={title}>
        <MenuBarExtra.Item title={`No active ${title.toLowerCase()}`} />
      </MenuBarExtra.Section>
    );
  }
  const hidden = transfers.length - MAX_ITEMS;
  return (
    <MenuBarExtra.Section title={`${title} (${transfers.length})`}>
      {transfers.slice(0, MAX_ITEMS).map((transfer) => (
        <MenuBarExtra.Item
          key={transfer.id}
          icon={kind === "downloads" ? Icon.ArrowDown : Icon.ArrowUp}
          title={truncate(basename(transfer.filename), 40)}
          subtitle={`${Math.floor(transfer.percentComplete ?? 0)}% · ${formatSpeed(transfer.averageSpeed ?? 0)}`}
          tooltip={`${transfer.username}: ${transfer.filename}`}
          onAction={() => openCommand("show-transfers", { kind })}
        />
      ))}
      {hidden > 0 && (
        <MenuBarExtra.Item title={`${hidden} more…`} onAction={() => openCommand("show-transfers", { kind })} />
      )}
    </MenuBarExtra.Section>
  );
}

async function openCommand(name: string, context?: Record<string, unknown>) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showError(error, "Couldn't open command");
  }
}

function truncate(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}
