import { LocalStorage } from "@raycast/api";
import { useEffect, useState } from "react";
import { connectPeer, issueSession, localEnvironment, Peer } from "./connection";
import { Machine } from "./model";
import type { Session } from "./rpc";
import { View, watch } from "./watch";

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
    let discovered = false;
    const publish = () => {
      if (stopped) return;
      const machines = [...rows.values()];
      setMachines(machines);
      // Raycast may keep the first completed render as its snapshot. Include
      // paired peers and their icons before reporting that the widget is ready.
      if (
        discovered &&
        machines.every((m) => !watchers.has(m.id) || (m.device && m.threads && (view !== "providers" || m.providers)))
      )
        setLoading(false);
    };
    setLoading(true);
    setError(undefined);
    const deadline = setTimeout(() => {
      if (!stopped) setLoading(false);
    }, 9000);

    function listen(machine: Machine, session: Session) {
      const { id, local } = machine;
      watchers.set(
        id,
        watch(
          session,
          view,
          (patch) => {
            rows.set(id, { ...rows.get(id)!, ...patch });
            publish();
          },
          (unauthorized) => {
            watchers.delete(id);
            rows.set(id, { ...machine, online: false, connected: !unauthorized });
            if (unauthorized) void LocalStorage.removeItem(key(id));
            if (local) {
              setLoading(false);
              setError("T3 disconnected");
              retry();
            } // The next link discovery retries disconnected peers.
            publish();
          },
          local ? discover : undefined,
        ),
      );
    }

    async function discover(peers: Peer[], remember = true) {
      if (remember) {
        const names = JSON.stringify(peers.map(({ environmentId, label }) => ({ environmentId, label })));
        if ((await LocalStorage.getItem("peers")) !== names) await LocalStorage.setItem("peers", names);
        if (stopped) return;
      }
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
          if (watchers.has(id)) return;
          const session = await savedSession(id);
          if (stopped) return;
          const machine = { id, name: peer.label, online: peer.status === "reachable", connected: !!session };
          rows.set(id, machine);
          if (session) listen(machine, session);
        }),
      );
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
      setLoading(false);
      rows.set("local", { id: "local", local: true, name: "Local", online: false });
      publish();
      const peers = await LocalStorage.getItem<string>("peers");
      if (peers && !stopped) await discover(JSON.parse(peers), false);
      retry();
    });
    return () => {
      stopped = true;
      clearTimeout(deadline);
      timers.forEach(clearTimeout);
      watchers.forEach((stop) => stop());
    };
  }, [view, version]);
  return { machines, loading, error, reload };
}
