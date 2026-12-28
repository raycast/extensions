// Pings the router, one host on the internet and every saved machine, only while `active`.
import { useCallback, useEffect, useRef } from "react";
import {
  INTERNET,
  type PingTrack,
  ROUTER,
  addPing,
  canPing,
  parsePing,
  parseRoute,
  parseSshRoute,
  pingArgs,
} from "../core/pings";
import { run } from "../core/proc";
import type { Target } from "../remote/target";
import { streamLines } from "../sources/lines";
import type { Connection } from "../sources/live";

/** After a run that ended at once, such as without a network. */
const RETRY_MS = 5000;
const EVERY_S = { near: 1, machine: 2 };

/** Where to find it, or why it cannot be pinged. Asks only this Mac's own settings and connects to nothing. */
async function locate(t: Target): Promise<{ host?: string; note?: string }> {
  const r = await run("/usr/bin/ssh", ["-G", "--", t.host], 5000);
  const { host, via } = parseSshRoute(r.stdout);
  if (via) return { note: "Via another machine" };
  if (host?.includes(":")) return { note: "IPv6 is not measured" };
  return host && canPing(host) ? { host } : { note: "Name not found" };
}

/**
 * Returns a function that gives the tracks as they are now. New answers do not redraw anything: the screen draws once a second
 * with the machine's own readings, and takes them along.
 */
export function usePings(active: boolean, internet: string, machines: Target[] | undefined): () => PingTrack[] {
  const tracks = useRef<PingTrack[]>([]);
  const targets = JSON.stringify((machines ?? []).map(({ id, name, host }) => ({ id, name, host })));
  useEffect(() => {
    if (!active) return;
    let on = true;
    const jobs = new Map<string, Connection>();
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const track = (id: string, name: string): PingTrack => {
      const known = tracks.current.find((t) => t.id === id);
      if (known) return known;
      const t: PingTrack = { id, name, points: [] };
      tracks.current.push(t);
      return t;
    };
    const keepAsking = (t: PingTrack, everyS: number, find: () => Promise<{ host?: string; note?: string }>) => {
      const start = async () => {
        const { host, note } = await find();
        if (!on) return;
        // What was measured on another network says nothing about this one.
        if (host !== t.host) t.points = [];
        Object.assign(t, { host, note });
        let heard = false;
        const again = () => {
          const timer = setTimeout(
            () => {
              timers.delete(timer);
              if (on) void start();
            },
            heard ? 0 : RETRY_MS,
          );
          timers.add(timer);
        };
        if (!host) return again();
        jobs.set(
          t.id,
          streamLines("/sbin/ping", pingArgs(host, everyS), undefined, {
            line: (line) => {
              const answer = parsePing(line);
              if (!on || answer === undefined) return;
              heard = true;
              addPing(t, Date.now(), answer);
            },
            end: (_, stderr) => {
              if (!on) return;
              if (!heard) {
                addPing(t, Date.now(), "lost");
                if (/cannot resolve|unknown host/i.test(stderr)) t.note = "Name not found";
              }
              again();
            },
          }),
        );
      };
      void start();
    };

    const list = JSON.parse(targets) as Target[];
    tracks.current = tracks.current.filter((t) => [ROUTER, INTERNET].includes(t.id) || list.some((m) => m.id === t.id));
    keepAsking(track(INTERNET, "Internet"), EVERY_S.near, async () =>
      canPing(internet) ? { host: internet } : { note: "Fix address in settings" },
    );
    keepAsking(track(ROUTER, "Router"), EVERY_S.near, async () => {
      const { gateway } = parseRoute((await run("/sbin/route", ["-n", "get", "default"], 3000)).stdout);
      return gateway ? { host: gateway } : { note: "No router found" };
    });
    for (const m of list) keepAsking(track(m.id, m.name), EVERY_S.machine, () => locate(m));
    return () => {
      on = false;
      for (const job of jobs.values()) job.stop();
      for (const timer of timers) clearTimeout(timer);
    };
  }, [active, internet, targets]);
  // New objects, so that a card drawn from them knows about the change.
  return useCallback(() => tracks.current.map((t) => ({ ...t })), []);
}
