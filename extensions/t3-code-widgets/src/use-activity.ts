import { LocalStorage } from "@raycast/api";
import { useEffect, useState } from "react";
import { connectPeer, issueSession, localEnvironment, Peer } from "./connection";
import { Machine } from "./model";
import type { Session } from "./rpc";
import { hasInitialReadings, View, watch } from "./watch";

const key = (id: string) => "session/" + id;

async function savedSession(id: string) {
  const stored = await LocalStorage.getItem<string>(key(id));
  if (!stored) return;
  const session: Session = JSON.parse(stored);
  if (session.expires > Date.now() + 10000) return session;
}

export async function pair(id: string) {
  const session = await connectPeer(id);
  await LocalStorage.setItem(key(id), JSON.stringify(session));
}

export function useActivity(view: View) {
  const [version, setVersion] = useState(0);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const reload = () => setVersion((n) => n + 1);

  useEffect(() => {
    let stopped = false;
    const rows = new Map<string, Machine>();
    const watchers = new Map<string, () => void>();
    const timers = new Set<NodeJS.Timeout>();
    const retry = () => {
      if (!stopped) timers.add(setTimeout(reload, 10000));
    };
    let discovering = false;
    let discovered = false;
    const pending = new Set<string>();
    const publish = () => {
      if (stopped) return;
      const machines = [...rows.values()];
      setMachines(machines);
      // Raycast saves the first completed render, including on background runs.
      if (discovered && !pending.size) setLoading(false);
    };
    setLoading(true);
    setError(undefined);

    function listen(machine: Machine, session: Session) {
      const { id, local } = machine;
      // A silent shell/config stream must not block forever. Give each peer
      // its own deadline, including peers found late during startup.
      pending.add(id);
      const deadline = setTimeout(() => {
        pending.delete(id);
        publish();
      }, 10000);
      function settle() {
        clearTimeout(deadline);
        pending.delete(id);
      }
      const stop = watch(
        session,
        view,
        (patch) => {
          const updated = { ...rows.get(id)!, ...patch };
          rows.set(id, updated);
          if (pending.has(id) && hasInitialReadings(view, updated)) settle();
          publish();
        },
        (unauthorized) => {
          settle();
          watchers.delete(id);
          rows.set(id, { ...machine, name: rows.get(id)!.name, online: false, connected: !unauthorized });
          if (unauthorized) void LocalStorage.removeItem(key(id));
          if (local) {
            setError("T3 disconnected");
            void discover();
            retry();
          } // The next link discovery retries disconnected peers.
          publish();
        },
        local ? discover : undefined,
      );
      watchers.set(id, () => {
        settle();
        stop();
      });
    }

    async function discover(peers?: Peer[]) {
      // Use cached names on startup failure, but keep live rows on later failures.
      if (discovering || (!peers && discovered)) return;
      discovering = true;
      try {
        if (peers) {
          const names = JSON.stringify(peers.map(({ environmentId, label }) => ({ environmentId, label })));
          if ((await LocalStorage.getItem("peers")) !== names) await LocalStorage.setItem("peers", names);
        } else {
          const saved = JSON.parse((await LocalStorage.getItem<string>("peers")) ?? "[]");
          peers = Array.isArray(saved) ? saved.filter((peer) => peer?.environmentId && peer.label) : [];
        }
      } catch {
        // A missing or unreadable cache doesn't prevent live discovery.
        peers ??= [];
      }
      if (stopped) return;
      const linked = new Set(peers.map((p) => p.environmentId));
      for (const [id, m] of rows) {
        if (m.local || linked.has(id)) continue;
        watchers.get(id)?.();
        watchers.delete(id);
        rows.delete(id);
      }
      await Promise.all(
        peers.map(async (peer) => {
          const id = peer.environmentId;
          const current = rows.get(id);
          if (current && watchers.has(id)) {
            if (current.name !== peer.label) rows.set(id, { ...current, name: peer.label });
            return;
          }
          const session = await savedSession(id).catch(() => undefined);
          if (stopped) return;
          const machine = { id, name: peer.label, online: peer.status === "reachable", connected: !!session };
          rows.set(id, machine);
          if (session) listen(machine, session);
        }),
      );
      discovering = false;
      discovered = true;
      publish();
    }

    async function start() {
      const { environmentId: id, label: name, origin } = await localEnvironment();
      let session = await savedSession(id);
      if (!session || session.origin !== origin) {
        session = await issueSession(origin);
        await LocalStorage.setItem(key(id), JSON.stringify(session));
      }
      if (stopped) return;
      const machine = { id, name, local: true, online: false };
      rows.set(id, machine);
      listen(machine, session);
    }
    start().catch(async () => {
      if (stopped) return;
      setError("Open T3 Code and check its CLI");
      rows.set("local", { id: "local", local: true, name: "Local", online: false });
      publish();
      await discover();
      retry();
    });
    return () => {
      stopped = true;
      timers.forEach(clearTimeout);
      watchers.forEach((stop) => stop());
    };
  }, [view, version]);
  return { machines, loading, error, reload };
}
