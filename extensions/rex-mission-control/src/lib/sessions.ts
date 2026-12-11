import { getPreferenceValues } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useEffect, useState } from "react";
import { parseSnapshot } from "./model";
import { follow } from "./rex";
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
