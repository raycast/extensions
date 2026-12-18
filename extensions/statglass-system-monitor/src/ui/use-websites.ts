// The Websites row: the saved list, the background check's last results at once, and fresh checks while the row is open.
// Shared by every view that shows it, so a site added or removed in the Websites list shows on the Dashboard as well.
import { useEffect, useMemo, useState } from "react";
import type { WebsiteCheck } from "../core/websites";
import { checkWebsite, lastChecks, saveWebsites, savedWebsites } from "../store/websites";

/** A request each; a minute apart, as the background check. */
const EVERY_MS = 60_000;

export type Websites = {
  list: string[];
  checks: Record<string, WebsiteCheck>;
  add: (url: string) => Promise<void>;
  remove: (url: string) => Promise<void>;
};

type Shared = { list?: string[]; checks: Record<string, WebsiteCheck> };

let shared: Shared = { checks: {} };
const listeners = new Set<(s: Shared) => void>();

function publish(next: Partial<Shared>) {
  shared = { ...shared, ...next };
  listeners.forEach((l) => l(shared));
}

/** The newer of each: a check made here, or the background check's. */
function newest(a: Record<string, WebsiteCheck>, b: Record<string, WebsiteCheck>) {
  const out = { ...a };
  for (const [url, c] of Object.entries(b)) if (!out[url] || out[url].at < c.at) out[url] = c;
  return out;
}

const add = async (url: string) => publish({ list: await saveWebsites((l) => [...l, url]) });
const remove = async (url: string) => publish({ list: await saveWebsites((l) => l.filter((u) => u !== url)) });

/** `polling`: checks every site once a minute, while a view that shows them is open. */
export function useWebsites(wanted: boolean, polling: boolean): Websites | undefined {
  const [state, setState] = useState<Shared>(shared);
  useEffect(() => {
    if (!wanted) return;
    listeners.add(setState);
    publish({ checks: newest(shared.checks, lastChecks()) });
    void savedWebsites().then((list) => publish({ list }));
    return () => void listeners.delete(setState);
  }, [wanted]);
  const list = wanted ? state.list : undefined;
  const key = list?.join(" ");
  useEffect(() => {
    if (!polling || !list?.length) return;
    let on = true;
    const ask = () =>
      list.forEach((url) =>
        checkWebsite(url).then((c) => {
          if (on) publish({ checks: { ...shared.checks, [url]: c } });
        }),
      );
    ask();
    const timer = setInterval(ask, EVERY_MS);
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, [polling, key]);
  // The same object until something changes, so the Dashboard does not draw again for nothing.
  return useMemo(() => list && { list, checks: state.checks, add, remove }, [list, state.checks]);
}
