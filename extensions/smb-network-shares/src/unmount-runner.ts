import { Toast, showToast } from "@raycast/api";
import { loadConfig, mountHostHintsForServer } from "./config";
import { ShareProgress } from "./mount-runner";
import { isShareMounted, listSmbMounts, unmountVolume } from "./smb";
import { SmbServer } from "./types";

export type UnmountResult = {
  ejected: number;
  failed: string[];
  summary: string;
};

async function countMountedShares(servers: SmbServer[]): Promise<number> {
  const mounts = await listSmbMounts();
  let n = 0;
  for (const server of servers) {
    const hosts = mountHostHintsForServer(server);
    for (const share of server.shares) {
      if (isShareMounted(mounts, hosts, share)) n += 1;
    }
  }
  return n;
}

export async function unmountShare(
  server: SmbServer,
  share: string,
  onShareProgress?: (p: ShareProgress) => void,
): Promise<{ ok: boolean; error?: string }> {
  const hosts = mountHostHintsForServer(server);
  const mounts = await listSmbMounts();
  const hit = isShareMounted(mounts, hosts, share);
  if (!hit) {
    return { ok: false, error: "not mounted" };
  }
  onShareProgress?.({ current: 1, total: 1, label: `${server.label} · ${share}` });
  const ok = await unmountVolume(hit.volumePath);
  return ok ? { ok: true } : { ok: false, error: "unmount failed" };
}

export async function unmountServerShares(
  server: SmbServer,
  onShareProgress?: (p: ShareProgress) => void,
  /** When set, progress uses this global total and advances from `current` via callback ownership in parent. */
  global?: { getCurrent: () => number; total: number; bump: () => number },
): Promise<UnmountResult> {
  const hosts = mountHostHintsForServer(server);
  let ejected = 0;
  const failed: string[] = [];

  if (!server.shares.length) {
    return { ejected: 0, failed: [], summary: `${server.label} 0 (no shares in config)` };
  }

  // Collect currently mounted shares for this server (total for local-only progress)
  const mountsAtStart = await listSmbMounts();
  const mountedShares: string[] = [];
  for (const share of server.shares) {
    if (isShareMounted(mountsAtStart, hosts, share)) mountedShares.push(share);
  }

  const localTotal = mountedShares.length;
  let localCurrent = 0;

  for (const share of mountedShares) {
    if (global) {
      const current = global.bump();
      onShareProgress?.({
        current,
        total: global.total,
        label: `${server.label} · ${share}`,
      });
    } else {
      localCurrent += 1;
      onShareProgress?.({
        current: localCurrent,
        total: localTotal,
        label: `${server.label} · ${share}`,
      });
    }

    const mounts = await listSmbMounts();
    const hit = isShareMounted(mounts, hosts, share);
    if (!hit) continue;
    if (await unmountVolume(hit.volumePath)) {
      ejected += 1;
    } else {
      failed.push(`${server.label}·${share}`);
    }
  }

  return {
    ejected,
    failed,
    summary: `${server.label} ${ejected}/${server.shares.length}`,
  };
}

export async function unmountAllManagedShares(onShareProgress?: (p: ShareProgress) => void): Promise<UnmountResult> {
  const config = await loadConfig();
  if (!config.servers.length) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No servers configured",
      message: "Run Setup Network Shares first",
    });
    return { ejected: 0, failed: [], summary: "" };
  }

  const total = await countMountedShares(config.servers);
  let current = 0;
  const global = onShareProgress
    ? {
        getCurrent: () => current,
        total,
        bump: () => {
          current += 1;
          return current;
        },
      }
    : undefined;

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Unmounting ${config.servers.length} server(s)`,
  });

  let ejected = 0;
  const failed: string[] = [];
  const perServer: string[] = [];

  for (const server of config.servers) {
    toast.message = server.label;
    const part = await unmountServerShares(server, onShareProgress, global);
    ejected += part.ejected;
    failed.push(...part.failed);
    perServer.push(part.summary);
  }

  const summary = perServer.join(" · ");
  if (failed.length) {
    toast.style = Toast.Style.Failure;
    toast.title = `Unmounted ${ejected} (with errors)`;
    toast.message = `${summary} — failed: ${failed.slice(0, 3).join("; ")}`;
    return { ejected, failed, summary };
  }
  toast.style = Toast.Style.Success;
  toast.title = ejected ? `Unmounted ${ejected}` : "Nothing to unmount";
  toast.message = ejected ? summary : "No matching managed mounts found";
  return { ejected, failed, summary };
}
