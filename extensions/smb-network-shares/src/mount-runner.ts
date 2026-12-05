import { Clipboard, LaunchType, Toast, launchCommand, open, showToast } from "@raycast/api";
import { connectionHostsForServer, loadConfig, mountHostHintsForServer } from "./config";
import { SmbServer } from "./types";
import { canReach, isShareMounted, listSmbMounts, mountShare } from "./smb";

/** Probe routes in configured order; primary is preferred, alternates are fallbacks. */
export async function orderedReachableHosts(hosts: string[]): Promise<string[]> {
  const checks = await Promise.all(hosts.map((host) => canReach(host)));
  return hosts.filter((_, index) => checks[index]);
}

export async function pickReachableHost(hosts: string[]): Promise<string | null> {
  const list = await orderedReachableHosts(hosts);
  return list[0] ?? null;
}

export type MountOutcome = {
  serverLabel: string;
  share: string;
  status: "ok" | "already" | "fail";
  error?: string;
  volumePath?: string;
  alternateHost?: string;
};

/** Global share-counter progress for menu bar / callers. */
export type ShareProgress = {
  current: number;
  total: number;
  label: string;
};

export async function mountServerShares(
  server: SmbServer,
  onProgress?: (msg: string) => void,
  onlyShares?: string[],
  onShareBegin?: (share: string) => void,
): Promise<MountOutcome[]> {
  const hosts = connectionHostsForServer(server);
  const mountHints = mountHostHintsForServer(server);
  const tryHosts = await orderedReachableHosts(hosts);
  const outcomes: MountOutcome[] = [];
  const shares =
    onlyShares && onlyShares.length > 0 ? server.shares.filter((s) => onlyShares.includes(s)) : server.shares;

  if (!shares.length) {
    outcomes.push({
      serverLabel: server.label,
      share: "(none)",
      status: "fail",
      error: onlyShares?.length ? "share not in config" : "no shares in config — re-run Setup and select shares",
    });
    return outcomes;
  }

  if (!tryHosts.length) {
    for (const share of shares) {
      onShareBegin?.(share);
      outcomes.push({ serverLabel: server.label, share, status: "fail", error: "unreachable" });
    }
    return outcomes;
  }

  let mounts = await listSmbMounts();
  let index = 0;
  for (const share of shares) {
    index += 1;
    onShareBegin?.(share);
    onProgress?.(`${server.label} · ${index}/${shares.length} ${share}`);
    const existing = isShareMounted(mounts, mountHints, share);
    if (existing) {
      outcomes.push({
        serverLabel: server.label,
        share,
        status: "already",
        volumePath: existing.volumePath,
      });
      continue;
    }

    let mounted = false;
    let lastError: string | undefined;
    for (const host of tryHosts) {
      onProgress?.(`${server.label} · ${index}/${shares.length} ${share} @ ${host}`);
      const result = await mountShare(server.username, host, share);
      mounts = await listSmbMounts();
      const after = isShareMounted(mounts, mountHints, share);
      if (result.ok || after) {
        outcomes.push({
          serverLabel: server.label,
          share,
          status: "ok",
          volumePath: after?.volumePath,
          alternateHost: host !== server.host ? host : undefined,
        });
        mounted = true;
        break;
      }
      lastError = result.error;
    }
    if (!mounted) {
      outcomes.push({
        serverLabel: server.label,
        share,
        status: "fail",
        error: lastError || "mount failed",
      });
    }
  }
  return outcomes;
}

export function summarizeOutcomes(outcomes: MountOutcome[]): {
  summary: string;
  anyNew: boolean;
  anyFail: boolean;
  allAlready: boolean;
  firstVolume?: string;
} {
  const byServer = new Map<string, { ok: number; total: number; fails: string[]; alternateHosts: Set<string> }>();
  let anyNew = false;
  let anyFail = false;
  let firstVolume: string | undefined;
  for (const o of outcomes) {
    const row = byServer.get(o.serverLabel) || { ok: 0, total: 0, fails: [], alternateHosts: new Set<string>() };
    row.total += 1;
    if (o.status === "ok" || o.status === "already") row.ok += 1;
    if (o.alternateHost) row.alternateHosts.add(o.alternateHost);
    if (o.status === "ok") {
      anyNew = true;
      if (!firstVolume && o.volumePath) firstVolume = o.volumePath;
    }
    if (o.status === "already" && !firstVolume && o.volumePath) firstVolume = o.volumePath;
    if (o.status === "fail") {
      anyFail = true;
      row.fails.push(`${o.share}${o.error ? ` (${o.error})` : ""}`);
    }
    byServer.set(o.serverLabel, row);
  }
  const parts: string[] = [];
  for (const [label, row] of byServer) {
    const via = row.alternateHosts.size ? ` via ${[...row.alternateHosts].join(", ")}` : "";
    if (row.fails.length) {
      parts.push(`${label} ${row.ok}/${row.total}${via} — failed: ${row.fails.slice(0, 3).join("; ")}`);
    } else {
      parts.push(`${label} ${row.ok}/${row.total}${via}`);
    }
  }
  const allAlready = !anyNew && !anyFail && outcomes.length > 0;
  return { summary: parts.join(" · "), anyNew, anyFail, allAlready, firstVolume };
}

export async function runMountAll(servers?: SmbServer[], onShareProgress?: (p: ShareProgress) => void): Promise<void> {
  const config = await loadConfig();
  const list = servers ?? config.servers;
  if (!list.length) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No servers configured",
      message: "Run Setup Network Shares first",
      primaryAction: {
        title: "Open Setup",
        onAction: async () => {
          try {
            await launchCommand({ name: "setup-network-shares", type: LaunchType.UserInitiated });
          } catch (error) {
            await showToast({ style: Toast.Style.Failure, title: "Could not open Setup", message: String(error) });
          }
        },
      },
    });
    return;
  }

  const total = list.reduce((n, s) => n + s.shares.length, 0);
  let current = 0;

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Mounting ${list.length} server(s)`,
    message: "Starting…",
  });

  const outcomes: MountOutcome[] = [];
  for (const server of list) {
    toast.message = `${server.label}…`;
    const part = await mountServerShares(
      server,
      (msg) => {
        toast.message = msg;
      },
      undefined,
      (share) => {
        current += 1;
        onShareProgress?.({
          current,
          total,
          label: `${server.label} · ${share}`,
        });
      },
    );
    outcomes.push(...part);
  }

  const { summary, anyNew, anyFail, allAlready, firstVolume } = summarizeOutcomes(outcomes);

  const openFinder = {
    title: "Open in Finder",
    onAction: async () => {
      if (firstVolume) await open(firstVolume);
    },
  };
  const copyPath = {
    title: "Copy path",
    onAction: async () => {
      if (firstVolume) await Clipboard.copy(firstVolume);
    },
  };

  if (anyFail) {
    toast.style = Toast.Style.Failure;
    toast.title = "Mount finished with errors";
    toast.message = summary;
    toast.primaryAction = firstVolume ? openFinder : undefined;
    return;
  }
  if (allAlready) {
    toast.style = Toast.Style.Success;
    toast.title = "Already mounted";
    toast.message = summary;
    toast.primaryAction = openFinder;
    toast.secondaryAction = copyPath;
    return;
  }
  toast.style = Toast.Style.Success;
  toast.title = anyNew ? "Mounted" : "Done";
  toast.message = summary;
  toast.primaryAction = openFinder;
  toast.secondaryAction = copyPath;
}

/** Mount a single configured share on a server (toast UX). */
export async function runMountShare(
  server: SmbServer,
  share: string,
  onShareProgress?: (p: ShareProgress) => void,
): Promise<void> {
  await runMountAll([{ ...server, shares: [share] }], onShareProgress);
}
