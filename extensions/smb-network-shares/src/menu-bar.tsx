import {
  Clipboard,
  Color,
  Icon,
  LaunchType,
  MenuBarExtra,
  Toast,
  environment,
  launchCommand,
  open,
  showToast,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { ShareProgress, runMountAll, runMountShare } from "./mount-runner";
import {
  MenuSnapshot,
  buildMenuSnapshot,
  getServerById,
  loadCachedSnapshot,
  setBrowseIntent,
} from "./menu-bar-snapshot";
import { smbUrl } from "./share-urls";
import { unmountAllManagedShares, unmountServerShares, unmountShare } from "./unmount-runner";

const MENU_ICON = Icon.HardDrive;

type BusyState = {
  kind: "mount" | "unmount";
  current: number;
  total: number;
};

async function launchSafely(options: Parameters<typeof launchCommand>[0], title: string) {
  try {
    await launchCommand(options);
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title, message: String(error) });
  }
}

export default function Command() {
  const cached = loadCachedSnapshot();
  const [snapshot, setSnapshot] = useState<MenuSnapshot | null>(cached);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState<BusyState | null>(null);
  const isBackground = environment.launchType === LaunchType.Background;

  const refreshSnapshot = useCallback(async () => {
    const snap = await buildMenuSnapshot();
    setSnapshot(snap);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const snap = await buildMenuSnapshot();
        if (cancelled) return;
        setSnapshot(snap);
        console.log(`[menu-bar] snapshot ${snap.buildMs}ms · ${snap.servers.length} servers · bg=${isBackground}`);
      } catch (error) {
        if (!cancelled) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could not refresh share status",
            message: String(error),
          });
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isBackground]);

  const withBusy = useCallback(
    async (kind: "mount" | "unmount", run: (onProgress: (p: ShareProgress) => void) => Promise<void>) => {
      setBusy({ kind, current: 0, total: 0 });
      try {
        await run((p) => {
          setBusy({ kind, current: p.current, total: p.total });
        });
      } finally {
        setBusy(null);
        await refreshSnapshot();
      }
    },
    [refreshSnapshot],
  );

  const mounted = snapshot?.totals.mounted ?? 0;
  const total = snapshot?.totals.total ?? 0;
  const onlineCount = snapshot?.servers.filter((s) => s.online).length ?? 0;
  const idleStatus = `${onlineCount} online • ${mounted}/${total} shares`;
  const busyTitle =
    busy && busy.total > 0
      ? `${busy.kind === "mount" ? "Mounting" : "Unmounting"}… ${busy.current}/${busy.total}`
      : busy
        ? `${busy.kind === "mount" ? "Mounting" : "Unmounting"}…`
        : undefined;
  const statusLine = busyTitle ?? idleStatus;
  const tooltip =
    !snapshot || snapshot.servers.length === 0
      ? "Network Shares"
      : busyTitle
        ? `Network Shares · ${busyTitle}`
        : `Network Shares · ${onlineCount} online · ${mounted}/${total} shares`;
  const showSpinner = isLoading || busy != null;

  if (!snapshot || snapshot.servers.length === 0) {
    return (
      <MenuBarExtra icon={MENU_ICON} isLoading={showSpinner} tooltip={tooltip}>
        <MenuBarExtra.Item
          title="Open Setup…"
          icon={Icon.Gear}
          onAction={() =>
            launchSafely({ name: "setup-network-shares", type: LaunchType.UserInitiated }, "Could not open Setup")
          }
        />
      </MenuBarExtra>
    );
  }

  return (
    <MenuBarExtra icon={MENU_ICON} title={busyTitle} isLoading={showSpinner} tooltip={tooltip}>
      <MenuBarExtra.Item title={statusLine} />

      <MenuBarExtra.Section title="Servers">
        {snapshot.servers.map((server) => (
          <MenuBarExtra.Submenu
            key={server.id}
            title={`${server.label} · ${server.mounted}/${server.total}`}
            icon={
              server.online
                ? {
                    source: Icon.HardDrive,
                    tintColor: server.mounted > 0 ? Color.Green : Color.SecondaryText,
                  }
                : Icon.WifiDisabled
            }
          >
            <MenuBarExtra.Item
              title={`Mount All on ${server.label}`}
              icon={Icon.Download}
              onAction={async () => {
                const s = await getServerById(server.id);
                if (!s) return;
                await withBusy("mount", (onProgress) => runMountAll([s], onProgress));
              }}
            />
            <MenuBarExtra.Item
              title={`Unmount All on ${server.label}`}
              icon={Icon.Eject}
              onAction={async () => {
                const s = await getServerById(server.id);
                if (!s) return;
                await withBusy("unmount", async (onProgress) => {
                  const r = await unmountServerShares(s, onProgress);
                  await showToast({
                    style: r.failed.length ? Toast.Style.Failure : Toast.Style.Success,
                    title: r.ejected ? `Unmounted ${r.ejected}` : "Nothing to unmount",
                    message: r.summary,
                  });
                });
              }}
            />
            <MenuBarExtra.Item
              title={`Edit Server ${server.label}…`}
              icon={Icon.Pencil}
              onAction={() =>
                launchSafely(
                  {
                    name: "shares-status",
                    type: LaunchType.UserInitiated,
                    context: { editServerId: server.id },
                  },
                  "Could not open Shares Status",
                )
              }
            />
            {server.shares.map((share) => {
              const treeKey = `${server.id}::${share.name}`;
              return (
                <MenuBarExtra.Submenu
                  key={treeKey}
                  title={share.name}
                  icon={{
                    source: Icon.HardDrive,
                    tintColor: share.mounted ? Color.Green : Color.SecondaryText,
                  }}
                >
                  {share.mounted && share.volumePath ? (
                    <>
                      <MenuBarExtra.Item
                        title={`Browse “${share.name}” in Raycast`}
                        icon={Icon.List}
                        onAction={async () => {
                          setBrowseIntent({
                            serverId: server.id,
                            serverLabel: server.label,
                            hostForUrl: server.hostForUrl,
                            share: share.name,
                            volumePath: share.volumePath!,
                            relativePath: "",
                          });
                          await launchSafely(
                            { name: "browse-share", type: LaunchType.UserInitiated },
                            "Could not open Browse Share",
                          );
                        }}
                      />
                      <MenuBarExtra.Item
                        title={`Copy SMB URL · ${share.name}`}
                        icon={Icon.Link}
                        onAction={async () => {
                          await Clipboard.copy(smbUrl(server.hostForUrl, share.name));
                          await showToast({ style: Toast.Style.Success, title: "Copied SMB URL" });
                        }}
                      />
                      <MenuBarExtra.Item
                        title={`Copy UNIX Path · ${share.name}`}
                        icon={Icon.Clipboard}
                        onAction={async () => {
                          await Clipboard.copy(share.volumePath!);
                          await showToast({ style: Toast.Style.Success, title: "Copied path" });
                        }}
                      />
                      <MenuBarExtra.Item
                        title={`Unmount “${share.name}”`}
                        icon={Icon.Eject}
                        onAction={async () => {
                          const s = await getServerById(server.id);
                          if (!s) return;
                          await withBusy("unmount", async (onProgress) => {
                            const r = await unmountShare(s, share.name, onProgress);
                            await showToast({
                              style: r.ok ? Toast.Style.Success : Toast.Style.Failure,
                              title: r.ok ? `Unmounted ${share.name}` : "Unmount failed",
                              message: r.error,
                            });
                          });
                        }}
                      />
                      <MenuBarExtra.Item
                        title={`Reveal “${share.name}” in Finder`}
                        icon={Icon.Finder}
                        onAction={() => open(share.volumePath!)}
                      />
                    </>
                  ) : (
                    <>
                      <MenuBarExtra.Item
                        title={`Mount “${share.name}”`}
                        icon={Icon.Download}
                        onAction={async () => {
                          const s = await getServerById(server.id);
                          if (!s) return;
                          await withBusy("mount", (onProgress) => runMountShare(s, share.name, onProgress));
                        }}
                      />
                      <MenuBarExtra.Item
                        title={`Copy SMB URL · ${share.name}`}
                        icon={Icon.Link}
                        onAction={async () => {
                          await Clipboard.copy(smbUrl(server.hostForUrl, share.name));
                          await showToast({ style: Toast.Style.Success, title: "Copied SMB URL" });
                        }}
                      />
                    </>
                  )}
                </MenuBarExtra.Submenu>
              );
            })}
          </MenuBarExtra.Submenu>
        ))}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Quick">
        <MenuBarExtra.Item
          title="Search Shares…"
          icon={Icon.MagnifyingGlass}
          onAction={() =>
            launchSafely({ name: "search-shares", type: LaunchType.UserInitiated }, "Could not open Search Shares")
          }
        />
        <MenuBarExtra.Item
          title="Mount All"
          icon={Icon.Download}
          onAction={() => withBusy("mount", (onProgress) => runMountAll(undefined, onProgress))}
        />
        <MenuBarExtra.Item
          title="Unmount All"
          icon={Icon.Eject}
          onAction={() =>
            withBusy("unmount", async (onProgress) => {
              await unmountAllManagedShares(onProgress);
            })
          }
        />
        <MenuBarExtra.Item
          title="Open Shares Status…"
          icon={Icon.AppWindowList}
          onAction={() =>
            launchSafely({ name: "shares-status", type: LaunchType.UserInitiated }, "Could not open Shares Status")
          }
        />
        <MenuBarExtra.Item
          title="Setup…"
          icon={Icon.Gear}
          onAction={() =>
            launchSafely({ name: "setup-network-shares", type: LaunchType.UserInitiated }, "Could not open Setup")
          }
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
