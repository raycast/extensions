import { environment, getPreferenceValues } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { join } from "node:path";
import { useEffect, useState } from "react";
import { parseSnapshot, Session } from "./model";
import { follow, rex } from "./rex";
import { Hosts, watchHosts } from "./watcher";

/** Every host's sessions, this Mac's first, kept up to date while the command is open */
export function useSessions() {
  const [hosts, setHosts] = useCachedState<Hosts>("hosts", {});
  const [isLoading, setLoading] = useState(true);
  // The hosts heard from this time; the others show what was cached
  const [live, setLive] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setLoading(true);
    setLive([]);
    return watchHosts(
      (host, onSnapshot, onExit) =>
        follow(
          host,
          "watch.lua",
          (line) => {
            const snapshot = parseSnapshot(host, line);
            if (snapshot) onSnapshot(snapshot);
          },
          onExit,
        ),
      getPreferenceValues<Preferences>().otherHosts,
      (heard, loading) => {
        setLoading(loading);
        setLive(Object.keys(heard));
        // Until every host has answered, the others keep what they showed last time
        setHosts((shown) => (loading ? { ...shown, ...heard } : heard));
      },
    );
  }, [attempt]);

  const all = Object.keys(hosts)
    .sort((a, b) => Number(a !== "") - Number(b !== ""))
    .map((host) => ({ host, ...hosts[host], live: live.includes(host) }));
  return { hosts: all, isLoading, retry: () => setAttempt((n) => n + 1) };
}

// watch.lua prints the current sessions as it starts, so it can stop listening right after
async function snapshot(host: string, deadline: number) {
  const args = ["do", join(environment.assetsPath, "watch.lua"), "--all", "--for", "1ms"];
  const out = await rex(host, args, Math.max(deadline - Date.now(), 1));
  const read = parseSnapshot(host, out.split("\n")[0]);
  // It prints nothing when it can't read the sessions, which is not the same as there being none
  if (!read) throw new Error(`${host || "Rex"} didn't list its sessions.`);
  return read;
}

/**
 * Every host's sessions as they are now, this Mac's first, within the time given. Hosts that can't
 * be reached, or haven't answered by then, are left out.
 */
export async function currentSessions(timeout: number): Promise<Session[]> {
  const deadline = Date.now() + timeout;
  const local = await snapshot("", deadline);
  const others = getPreferenceValues<Preferences>().otherHosts ? local.hosts : [];
  const remote = await Promise.all(others.map((host) => snapshot(host, deadline).catch(() => undefined)));
  return [local, ...remote].flatMap((s) => s?.sessions ?? []);
}
