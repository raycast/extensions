import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  LaunchType,
  List,
  Toast,
  launchCommand,
  open,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { showFailureToast } from "@raycast/utils";
import { loadConfig, mountHostHintsForServer } from "./config";
import { runMountShare } from "./mount-runner";
import { ShareBrowseActionsWithExtras } from "./share-browse-actions";
import { serverReachability } from "./share-status";
import { smbUrl } from "./share-urls";
import { isShareMounted, listSmbMounts } from "./smb";
import { SmbServer } from "./types";
import { unmountShare } from "./unmount-runner";

type Row = {
  server: SmbServer;
  share: string;
  mounted: boolean;
  volumePath?: string;
  hostForUrl: string;
};

async function loadRows(): Promise<Row[]> {
  const cfg = await loadConfig();
  const mounts = await listSmbMounts();
  const next: Row[] = [];
  for (const server of cfg.servers) {
    const reach = await serverReachability(server);
    const hosts = mountHostHintsForServer(server);
    const hostForUrl = reach.hostUsed || server.host;
    for (const share of server.shares) {
      const hit = isShareMounted(mounts, hosts, share);
      next.push({ server, share, mounted: !!hit, volumePath: hit?.volumePath, hostForUrl });
    }
  }
  return next;
}

export default function Command() {
  const {
    data: rows = [],
    isLoading: loading,
    revalidate: refresh,
    error,
  } = usePromise(loadRows, [], {
    failureToastOptions: { title: "Could not load configured shares" },
  });

  return (
    <List isLoading={loading} searchBarPlaceholder="Filter shares — e.g. Movies">
      {error && !loading ? (
        <List.EmptyView
          title="Could not load shares"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
            </ActionPanel>
          }
        />
      ) : (
        rows.length === 0 &&
        !loading && (
          <List.EmptyView
            title="No shares configured"
            description="Run Setup Network Shares first"
            actions={
              <ActionPanel>
                <Action
                  title="Open Setup"
                  icon={Icon.Gear}
                  onAction={async () => {
                    try {
                      await launchCommand({ name: "setup-network-shares", type: LaunchType.UserInitiated });
                    } catch (error) {
                      await showFailureToast(error, { title: "Could not open Setup" });
                    }
                  }}
                />
              </ActionPanel>
            }
          />
        )
      )}
      {rows.map((row) => (
        <List.Item
          key={`${row.server.id}-${row.share}`}
          title={row.share}
          subtitle={row.server.label}
          icon={{
            source: Icon.HardDrive,
            tintColor: row.mounted ? Color.Green : Color.SecondaryText,
          }}
          accessories={[
            {
              tag: {
                value: row.mounted ? "Mounted" : "Not mounted",
                color: row.mounted ? Color.Green : Color.SecondaryText,
              },
            },
          ]}
          actions={
            <ActionPanel>
              {row.mounted && row.volumePath ? (
                <ShareBrowseActionsWithExtras
                  intent={{
                    serverId: row.server.id,
                    serverLabel: row.server.label,
                    hostForUrl: row.hostForUrl,
                    share: row.share,
                    volumePath: row.volumePath,
                    relativePath: "",
                  }}
                >
                  <Action
                    title="Unmount Share"
                    icon={Icon.Eject}
                    style={Action.Style.Destructive}
                    onAction={async () => {
                      const r = await unmountShare(row.server, row.share);
                      await showToast({
                        style: r.ok ? Toast.Style.Success : Toast.Style.Failure,
                        title: r.ok ? `Unmounted ${row.share}` : "Unmount failed",
                        message: r.error,
                      });
                      await refresh();
                    }}
                  />
                  <Action title="Reveal in Finder" icon={Icon.Finder} onAction={() => open(row.volumePath!)} />
                </ShareBrowseActionsWithExtras>
              ) : (
                <Action
                  title="Mount Share"
                  icon={Icon.Download}
                  onAction={async () => {
                    await runMountShare(row.server, row.share);
                    await refresh();
                  }}
                />
              )}
              <Action
                title="Copy Smb URL"
                icon={Icon.Link}
                onAction={async () => {
                  await Clipboard.copy(smbUrl(row.hostForUrl, row.share));
                  await showToast({ style: Toast.Style.Success, title: "Copied SMB URL" });
                }}
              />
              {row.volumePath && (
                <Action
                  title="Copy Unix Path"
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    await Clipboard.copy(row.volumePath!);
                    await showToast({ style: Toast.Style.Success, title: "Copied path" });
                  }}
                />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
