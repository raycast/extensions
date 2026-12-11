import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  LaunchProps,
  List,
  Toast,
  launchCommand,
  open,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePromise } from "@raycast/utils";
import { listTailscalePeers, matchingTailscalePeers } from "./address-discovery";
import { browseSmbServersStream } from "./bonjour";
import { connectionHostsForServer, loadConfig, mountHostHintsForServer, saveConfig } from "./config";
import { runMountAll, runMountShare } from "./mount-runner";
import { findMatchingServer } from "./server-match";
import {
  ServerReachability,
  formatDiskUsage,
  hostReachability,
  mountedShareCounts,
  serverReachability,
  volumeDiskUsage,
} from "./share-status";
import { isShareMounted, listSmbMounts, listSharesWithFallback } from "./smb";
import { ServerEditorForm } from "./server-editor-form";
import { DraftServer, SmbServer } from "./types";
import { unmountShare, unmountServerShares } from "./unmount-runner";
import { ShareBrowseActionsWithExtras } from "./share-browse-actions";

type ConfiguredRow = {
  server: SmbServer;
  reach: ServerReachability;
  alternateAddress?: string;
  seenOnLan: boolean;
  mounted: number;
  total: number;
};

type DiscoveredRow = {
  draft: DraftServer;
  reach: ServerReachability;
};

function openSetup() {
  void launchCommand({ name: "setup-network-shares", type: LaunchType.UserInitiated }).catch((error) =>
    showToast({ style: Toast.Style.Failure, title: "Could not open Setup", message: String(error) }),
  );
}

function ServerSharesView({
  server,
  reach,
  onChanged,
}: {
  server: SmbServer;
  reach: ServerReachability;
  onChanged: () => void;
}) {
  const { pop } = useNavigation();
  const {
    data,
    isLoading: loading,
    revalidate: refresh,
  } = usePromise(
    async (server: SmbServer, reach: ServerReachability) => {
      const m = await listSmbMounts();
      const hosts = connectionHostsForServer(server);
      const mountHints = mountHostHintsForServer(server);
      const nextUsage: Record<string, string> = {};
      for (const share of server.shares) {
        const hit = isShareMounted(m, mountHints, share);
        if (hit) {
          const disk = await volumeDiskUsage(hit.volumePath);
          nextUsage[share] = disk ? formatDiskUsage(disk) : "—";
        }
      }
      let availableCount: number | undefined;
      if (reach.online && server.username) {
        const orderedHosts = reach.hostUsed
          ? [reach.hostUsed, ...hosts.filter((host) => host !== reach.hostUsed)]
          : hosts;
        const listed = await listSharesWithFallback(orderedHosts, server.username);
        if (listed.shares.length) availableCount = listed.shares.length;
      }
      return { mounts: m, usage: nextUsage, availableCount };
    },
    [server, reach],
    { failureToastOptions: { title: "Could not load share status" } },
  );
  const mounts = data?.mounts ?? [];
  const usage = data?.usage ?? {};
  const availableCount = data?.availableCount;

  const mountHints = mountHostHintsForServer(server);

  return (
    <List isLoading={loading} navigationTitle={`${server.label} · Shares`} searchBarPlaceholder="Filter shares">
      <List.Section
        title={server.label}
        subtitle={[
          reach.ip ? `IP ${reach.ip}` : undefined,
          reach.hostUsed && reach.hostUsed !== server.host ? `Using ${reach.hostUsed}` : undefined,
          availableCount != null ? `${availableCount} available on server` : undefined,
          `${server.shares.length} configured`,
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        {server.shares.length === 0 && (
          <List.Item
            title="No shares configured"
            subtitle="Re-run Setup and select shares"
            icon={Icon.ExclamationMark}
            actions={
              <ActionPanel>
                <Action title="Open Setup" icon={Icon.Gear} onAction={openSetup} />
                <Action title="Back" icon={Icon.ArrowLeft} onAction={pop} />
              </ActionPanel>
            }
          />
        )}
        {server.shares.map((share) => {
          const hit = isShareMounted(mounts, mountHints, share);
          const accessories: List.Item.Accessory[] = [];
          if (hit) {
            accessories.push({ tag: { value: "Mounted", color: Color.Green } });
            if (usage[share]) accessories.push({ text: usage[share] });
          } else {
            accessories.push({ tag: { value: "Not mounted", color: Color.SecondaryText } });
          }
          return (
            <List.Item
              key={share}
              title={share}
              icon={
                hit
                  ? { source: Icon.HardDrive, tintColor: Color.Green }
                  : { source: Icon.HardDrive, tintColor: Color.SecondaryText }
              }
              accessories={accessories}
              actions={
                <ActionPanel>
                  {hit ? (
                    <ShareBrowseActionsWithExtras
                      intent={{
                        serverId: server.id,
                        serverLabel: server.label,
                        hostForUrl: reach.hostUsed || server.host,
                        share,
                        volumePath: hit.volumePath,
                        relativePath: "",
                      }}
                    >
                      <Action
                        title="Unmount Share"
                        icon={Icon.Eject}
                        style={Action.Style.Destructive}
                        onAction={async () => {
                          const r = await unmountShare(server, share);
                          await showToast({
                            style: r.ok ? Toast.Style.Success : Toast.Style.Failure,
                            title: r.ok ? `Unmounted ${share}` : `Could not unmount ${share}`,
                            message: r.error,
                          });
                          await refresh();
                          onChanged();
                        }}
                      />
                      <Action title="Reveal in Finder" icon={Icon.Finder} onAction={() => open(hit.volumePath)} />
                    </ShareBrowseActionsWithExtras>
                  ) : (
                    <Action
                      title="Mount Share"
                      icon={Icon.Download}
                      onAction={async () => {
                        await runMountShare(server, share);
                        await refresh();
                        onChanged();
                      }}
                    />
                  )}
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => void refresh()}
                  />
                  <Action
                    title="Back"
                    icon={Icon.ArrowLeft}
                    shortcut={{ modifiers: ["cmd"], key: "[" }}
                    onAction={pop}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

export default function Command({ launchContext }: LaunchProps) {
  const { push } = useNavigation();
  const [configured, setConfigured] = useState<ConfiguredRow[]>([]);
  const [discovered, setDiscovered] = useState<DiscoveredRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [browseNonce, setBrowseNonce] = useState(0);
  const configuredServersRef = useRef<SmbServer[]>([]);
  const editRequestedServerId =
    typeof launchContext?.editServerId === "string" ? launchContext.editServerId : undefined;
  const editScreenPushed = useRef(false);

  const { isLoading: configuredLoading, revalidate: refreshConfigured } = usePromise(
    async () => {
      const cfg = await loadConfig();
      configuredServersRef.current = cfg.servers;
      const [mounts, tailscale] = await Promise.all([listSmbMounts(), listTailscalePeers()]);
      const rows: ConfiguredRow[] = [];
      for (const server of cfg.servers) {
        const reach = await serverReachability(server);
        const counts = mountedShareCounts(server, mounts);
        const peers = matchingTailscalePeers(server.host, tailscale.peers);
        rows.push({
          server,
          reach,
          alternateAddress: server.altHosts.find(Boolean) || (peers.length === 1 ? peers[0].ip : undefined),
          seenOnLan: false,
          mounted: counts.mounted,
          total: counts.total,
        });
      }
      return rows;
    },
    [],
    {
      failureToastOptions: { title: "Could not load server status" },
      onData: (rows) =>
        setConfigured((previous) =>
          rows.map((row) => ({
            ...row,
            seenOnLan: previous.find((item) => item.server.id === row.server.id)?.seenOnLan ?? false,
          })),
        ),
    },
  );

  const reloadAll = useCallback(async () => {
    setLoading(true);
    setDiscovered([]);
    await refreshConfigured();
    setBrowseNonce((n) => n + 1);
  }, [refreshConfigured]);

  useEffect(() => {
    if (!editRequestedServerId || loading || configuredLoading || editScreenPushed.current) return;
    const row = configured.find((entry) => entry.server.id === editRequestedServerId);
    if (!row) return;
    editScreenPushed.current = true;
    push(
      <ServerEditorForm
        server={row.server}
        initialAlternateAddress={row.alternateAddress}
        onSave={async (values) => {
          const cfg = await loadConfig();
          await saveConfig({
            servers: cfg.servers.map((entry) => (entry.id === row.server.id ? { ...entry, ...values } : entry)),
          });
          await showToast({
            style: Toast.Style.Success,
            title: "Server updated",
            message: `${values.label} · ${values.host}`,
          });
          void refreshConfigured();
        }}
      />,
    );
  }, [configured, editRequestedServerId, loading, configuredLoading, push, refreshConfigured]);

  useEffect(() => {
    const ac = new AbortController();
    let active = true;
    setLoading(true);

    browseSmbServersStream(
      (server) => {
        if (ac.signal.aborted) return;
        const match = findMatchingServer(server, configuredServersRef.current);
        if (match) {
          setConfigured((rows) => rows.map((r) => (r.server.id === match.id ? { ...r, seenOnLan: true } : r)));
          return;
        }
        void (async () => {
          const reach = await hostReachability(server.host);
          if (ac.signal.aborted) return;
          setDiscovered((d) => {
            if (
              d.some(
                (x) =>
                  x.draft.host.toLowerCase() === server.host.toLowerCase() ||
                  x.draft.label.toLowerCase() === server.label.toLowerCase(),
              )
            ) {
              return d;
            }
            return [...d, { draft: server, reach }].sort((a, b) => a.draft.label.localeCompare(b.draft.label));
          });
        })();
      },
      { browseMs: 3000, signal: ac.signal },
    )
      .catch(async (e) => {
        if (ac.signal.aborted || !active) return;
        await showToast({
          style: Toast.Style.Failure,
          title: "Bonjour browse failed",
          message: e instanceof Error ? e.message : String(e),
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      ac.abort();
    };
  }, [browseNonce]);

  function configuredActions(row: ConfiguredRow) {
    const { server, reach } = row;
    return (
      <ActionPanel>
        <Action
          title="Show Shares"
          icon={Icon.List}
          onAction={() =>
            push(
              <ServerSharesView
                server={server}
                reach={reach}
                onChanged={() => {
                  void refreshConfigured();
                }}
              />,
            )
          }
        />
        <Action
          title="Mount All Shares"
          icon={Icon.Download}
          onAction={async () => {
            await runMountAll([server]);
            await refreshConfigured();
          }}
        />
        <Action
          title="Unmount All Shares"
          icon={Icon.Eject}
          style={Action.Style.Destructive}
          onAction={async () => {
            const toast = await showToast({
              style: Toast.Style.Animated,
              title: `Unmounting ${server.label}`,
            });
            const r = await unmountServerShares(server);
            toast.style = r.failed.length ? Toast.Style.Failure : Toast.Style.Success;
            toast.title = r.ejected ? `Unmounted ${r.ejected}` : "Nothing to unmount";
            toast.message = r.summary;
            await refreshConfigured();
          }}
        />
        <Action
          title="Edit Server"
          icon={Icon.Pencil}
          onAction={() =>
            push(
              <ServerEditorForm
                server={server}
                initialAlternateAddress={row.alternateAddress}
                onSave={async (values) => {
                  const cfg = await loadConfig();
                  await saveConfig({
                    servers: cfg.servers.map((entry) => (entry.id === server.id ? { ...entry, ...values } : entry)),
                  });
                  await showToast({
                    style: Toast.Style.Success,
                    title: "Server updated",
                    message: `${values.label} · ${values.host}`,
                  });
                  void refreshConfigured();
                }}
              />,
            )
          }
        />
        <Action title="Open Setup" icon={Icon.Gear} onAction={openSetup} />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => void reloadAll()}
        />
      </ActionPanel>
    );
  }

  return (
    <List isLoading={loading || configuredLoading} searchBarPlaceholder="Filter servers — status of shares and volumes">
      {configured.length === 0 && discovered.length === 0 && !loading && (
        <List.EmptyView
          title="No servers yet"
          description="Run Setup Network Shares or wait for Bonjour"
          icon={Icon.HardDrive}
          actions={
            <ActionPanel>
              <Action title="Open Setup" icon={Icon.Gear} onAction={openSetup} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void reloadAll()}
              />
            </ActionPanel>
          }
        />
      )}

      {configured.length > 0 && (
        <List.Section title="Configured" subtitle="Saved servers · mounted shares">
          {configured.map((row) => {
            const accessories: List.Item.Accessory[] = [];
            if (row.reach.online && row.reach.ip)
              accessories.push({ text: { value: row.reach.ip, color: Color.Green } });
            else if (!row.reach.online) accessories.push({ text: { value: "Unreachable", color: Color.Red } });
            accessories.push({ text: `${row.mounted}/${row.total} mounted` });

            return (
              <List.Item
                key={row.server.id}
                title={row.server.label}
                subtitle={row.server.host}
                icon={{
                  source: Icon.HardDrive,
                  tintColor: row.reach.online ? Color.Green : Color.SecondaryText,
                }}
                accessories={accessories}
                actions={configuredActions(row)}
              />
            );
          })}
        </List.Section>
      )}

      {discovered.length > 0 && (
        <List.Section title="Discovered" subtitle="Nearby servers · not saved yet">
          {discovered.map((row) => {
            const accessories: List.Item.Accessory[] = row.reach.ip
              ? [{ text: { value: `IP ${row.reach.ip}`, color: Color.Green } }]
              : [{ text: { value: "Unreachable", color: Color.Red } }];
            return (
              <List.Item
                key={`${row.draft.host}-${row.draft.label}`}
                title={row.draft.label}
                subtitle={row.draft.host}
                icon={{ source: Icon.HardDrive, tintColor: Color.Red }}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <Action title="Add Via Setup" icon={Icon.Plus} onAction={openSetup} />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={() => void reloadAll()}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
