// What Tailscale on this Mac knows about itself and its peers: the path to each, and when each key expires.
import { useEffect, useState } from "react";
import { parseSshRoute } from "../core/pings";
import { run } from "../core/proc";
import { type TailscaleNode, type TailscaleState, findPeer, parseTailscaleState } from "../remote/tailscale";
import type { Target } from "../remote/target";
import { tailscaleStatusJson } from "./use-saved-machines";
import type { MachineRef } from "./use-machine";

/** Paths change when a network does, and keys over days. Asking costs about 30 ms. */
const EVERY_MS = 30_000;

export function useTailscale(active: boolean): TailscaleState | undefined {
  const [state, setState] = useState<{ json: string; state?: TailscaleState }>();
  useEffect(() => {
    if (!active) return;
    let on = true;
    const read = async () => {
      const json = (await tailscaleStatusJson()) ?? "";
      if (on) setState((old) => (old?.json === json ? old : { json, state: parseTailscaleState(json) }));
    };
    void read();
    const timer = setInterval(read, EVERY_MS);
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, [active]);
  return state?.state;
}

/** Where ssh would really go for an alias, from this Mac's own settings. Connects to nothing. */
const sshHosts = new Map<string, Promise<string | undefined>>();
function sshHost(host: string): Promise<string | undefined> {
  let known = sshHosts.get(host);
  if (!known) {
    known = run("/usr/bin/ssh", ["-G", "--", host], 5000).then((r) => parseSshRoute(r.stdout).host);
    sshHosts.set(host, known);
  }
  return known;
}

/** The node a machine is on the tailnet, if it is one: this Mac itself, or a peer. */
export function useTailscaleNode(state: TailscaleState | undefined, machine: MachineRef | undefined) {
  const remote: Target | undefined = machine && machine !== "local" ? machine : undefined;
  const [resolved, setResolved] = useState<{ host: string; to?: string }>();
  useEffect(() => {
    if (!remote || !state) return;
    let on = true;
    sshHost(remote.host).then((to) => on && setResolved({ host: remote.host, to }));
    return () => {
      on = false;
    };
  }, [remote?.host, !!state]);
  if (!state || !machine) return undefined;
  if (machine === "local") return state.self && { node: state.self, self: true };
  const node: TailscaleNode | undefined = findPeer(state, [
    remote!.host,
    remote!.id.startsWith("tailscale:") ? remote!.id.slice("tailscale:".length) : undefined,
    resolved?.host === remote!.host ? resolved.to : undefined,
  ]);
  return node && { node, self: false };
}
