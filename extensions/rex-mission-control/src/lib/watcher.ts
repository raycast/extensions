import type { Session } from "./model";

/**
 * What a host last said: its sessions, or why it can't be reached. unread counts terminal reads that
 * failed, which still show what was read before.
 */
export type HostState = { sessions: Session[]; error?: string; unread?: number };
/** By host: "" for this Mac, or a host's label */
export type Hosts = Record<string, HostState>;
export type Snapshot = { sessions: Session[]; hosts: string[]; unread?: number };
/** Starts following a host's snapshots, and returns how to stop. onExit is for an end it didn't ask for. */
export type Follow = (host: string, onSnapshot: (s: Snapshot) => void, onExit: (reason: string) => void) => () => void;

export const RETRY_MS = 5000;
export const SLOWEST_RETRY_MS = 60000;
export const SILENCE_MS = 15000;
// A host says something at least once a minute, so after this long its connection has died quietly
export const QUIET_MS = 150000;

/**
 * Follows the sessions of this Mac and of the hosts its server lists, until the returned function
 * is called. onChange gets every host heard from so far, and whether some are still to answer.
 */
export function watchHosts(follow: Follow, otherHosts: boolean, onChange: (hosts: Hosts, loading: boolean) => void) {
  const state: Hosts = {};
  const last: Record<string, string> = {};
  const waiting = new Set([""]);
  const stops = new Map<string, () => void>();
  let stopped = false;

  const report = (host: string, value: HostState) => {
    const json = JSON.stringify(value);
    if (last[host] === json && !waiting.has(host)) return;
    last[host] = json;
    state[host] = value;
    waiting.delete(host);
    onChange({ ...state }, waiting.size > 0);
  };

  const watch = (host: string, retry = RETRY_MS) => {
    if (stopped) return;
    let stop = () => {};
    const fail = (error: string) => {
      stop();
      clearTimeout(timer);
      report(host, { sessions: [], error });
      // A host that stays away is tried less and less often; this Mac answers at once either way
      timer = setTimeout(() => watch(host, host ? Math.min(retry * 2, SLOWEST_RETRY_MS) : retry), retry);
    };
    // A host that connects and then says nothing, or stops saying anything, is given up on and tried again
    const silent = () => fail(`${host || "Rex"} didn't answer.`);
    let timer = setTimeout(silent, SILENCE_MS);
    stop = follow(
      host,
      (snapshot) => {
        clearTimeout(timer);
        timer = setTimeout(silent, QUIET_MS);
        retry = RETRY_MS;
        if (!host && otherHosts) reconcile(snapshot.hosts);
        report(host, { sessions: snapshot.sessions, ...(snapshot.unread ? { unread: snapshot.unread } : {}) });
      },
      fail,
    );
    stops.set(host, () => {
      stop();
      clearTimeout(timer);
    });
  };

  // This Mac's server says which hosts there are, also when one is added or removed later
  const reconcile = (labels: string[]) => {
    for (const label of labels.filter((l) => !stops.has(l))) {
      waiting.add(label);
      watch(label);
    }
    for (const host of [...stops.keys()].filter((h) => h && !labels.includes(h))) {
      stops.get(host)?.();
      stops.delete(host);
      waiting.delete(host);
      delete state[host];
      // What this Mac says next is passed on, even when its own sessions didn't change
      delete last[""];
    }
  };

  watch("");
  return () => {
    stopped = true;
    stops.forEach((stop) => stop());
  };
}
