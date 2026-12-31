// The machines the user added, kept in the launcher's own storage, and the ones that could be added.
import { LocalStorage } from "@raycast/api";
import { existsSync, readFileSync, readdirSync } from "fs";
import { homedir } from "os";
import { basename, dirname, isAbsolute, join } from "path";
import { useCallback, useEffect, useState } from "react";
import { run } from "../core/proc";
import { parseSshConfig } from "../remote/ssh-config";
import { parseTailscaleStatus } from "../remote/tailscale";
import { type Target, mergeDiscovered, parseMachines } from "../remote/target";

const KEY = "machines";

export type SavedMachines = {
  /** Undefined until storage has been read. */
  machines?: Target[];
  /** Adds a machine, or replaces the one with the same ID. */
  save: (t: Target) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

export function useSavedMachines(): SavedMachines {
  const [machines, setMachines] = useState<Target[]>();
  useEffect(() => {
    LocalStorage.getItem<string>(KEY).then(
      (json) => setMachines(parseMachines(json)),
      () => setMachines([]),
    );
  }, []);
  // Read again before every change, so another open command's change is not lost.
  const change = useCallback(async (edit: (list: Target[]) => Target[]) => {
    const list = edit(parseMachines(await LocalStorage.getItem<string>(KEY)));
    await LocalStorage.setItem(KEY, JSON.stringify(list));
    setMachines(list);
  }, []);
  const save = useCallback(
    (t: Target) =>
      change((list) => (list.some((m) => m.id === t.id) ? list.map((m) => (m.id === t.id ? t : m)) : [...list, t])),
    [change],
  );
  const remove = useCallback((id: string) => change((list) => list.filter((m) => m.id !== id)), [change]);
  return { machines, save, remove };
}

const systemKey = (id: string) => `system:${id}`;
/** Kept apart from the saved machines, because several machines can answer at the same moment. */
export const rememberSystem = (id: string, system: string) =>
  LocalStorage.setItem(systemKey(id), system).catch(() => undefined);

/** The IDs of the machines that are Macs, as far as they have ever answered. */
export function useMacs(machines: Target[] | undefined): Set<string> {
  const [macs, setMacs] = useState(() => new Set<string>());
  useEffect(() => {
    if (!machines?.length) return;
    Promise.all(machines.map((m) => LocalStorage.getItem<string>(systemKey(m.id)))).then(
      (systems) => setMacs(new Set(machines.filter((_, i) => systems[i] === "Darwin").map((m) => m.id))),
      () => undefined,
    );
  }, [machines]);
  return macs;
}

const read = (path: string) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
};

/** Included files, with "*" and "?" in the file name, as in "conf.d/*". */
function readInclude(pattern: string): string[] {
  const path = pattern.startsWith("~/") ? join(homedir(), pattern.slice(2)) : pattern;
  const full = isAbsolute(path) ? path : join(homedir(), ".ssh", path);
  if (!/[*?]/.test(full)) return [read(full)];
  const folder = dirname(full);
  const name = new RegExp(
    `^${basename(full)
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*")
      .replace(/\?/g, ".")}$`,
  );
  try {
    return readdirSync(folder)
      .filter((f) => !f.startsWith(".") && name.test(f))
      .sort()
      .map((f) => read(join(folder, f)));
  } catch {
    return [];
  }
}

const TAILSCALE = [
  "/usr/local/bin/tailscale",
  "/opt/homebrew/bin/tailscale",
  "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
];

/** `tailscale status --json` from this Mac, or nothing when Tailscale is not installed. About 30 ms. */
export async function tailscaleStatusJson(): Promise<string | undefined> {
  const tool = TAILSCALE.find((p) => existsSync(p));
  if (!tool) return undefined;
  // The app's own program answers on the command line only when told to.
  const env = { ...(process.env as Record<string, string>), TAILSCALE_BE_CLI: "1" };
  return (await run(tool, ["status", "--json"], 5000, env)).stdout || undefined;
}

export type Found = Target & { from: "SSH settings" | "Tailscale"; offline: boolean };

/** Looks only in files and tools on this Mac. No machine is contacted until the user adds it. */
export async function discover(): Promise<Found[]> {
  const hosts = parseSshConfig(read(join(homedir(), ".ssh", "config")), readInclude);
  const peers = parseTailscaleStatus((await tailscaleStatusJson()) ?? "{}").filter(
    (p) => !p.os || /^(linux|macos)$/i.test(p.os),
  );
  const offline = new Set(peers.filter((p) => !p.online).map((p) => `tailscale:${p.dnsName ?? p.name}`));
  return mergeDiscovered(hosts, peers)
    .map((t): Found => ({
      ...t,
      from: t.id.startsWith("tailscale:") ? "Tailscale" : "SSH settings",
      offline: offline.has(t.id),
    }))
    .sort((a, b) => Number(a.offline) - Number(b.offline));
}
