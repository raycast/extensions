import { Action, Icon, LocalStorage, environment, getPreferenceValues, Toast, showToast, Keyboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { makeZone, providers, shouldQuery, shouldRefresh, type Options, type State } from "./model.mts";
import { refreshSources } from "./reader.mts";

const modeKey = "show-end-times.v1";
const cacheKey = "provider-windows.v2";
const busyKey = "read-start.v2";
const desktop = join(homedir(), "Desktop", "Reset Countdown.app");
export function desktopAction() {
  return existsSync(desktop) ? (
    <Action.Open
      title="Open Desktop Countdown"
      icon={Icon.Window}
      target={desktop}
      shortcut={Keyboard.Shortcut.Common.Open}
    />
  ) : null;
}
function stateFrom(raw?: string): State {
  if (raw)
    try {
      const s = JSON.parse(raw);
      if (s && typeof s === "object") return s;
    } catch {
      /* Recover by reloading from the tools. */
    }
  return {};
}
let reading: Promise<State> | undefined;
async function poll(p: Options, force: boolean) {
  const items = await LocalStorage.allItems();
  const old = stateFrom(items[cacheKey] as string);
  const now = Date.now();
  const work = providers.some((k) => (shouldQuery(p, k) ? shouldRefresh(old[k], now) : Boolean(old[k])));
  if ((!force && !work) || now - Number(items[busyKey] || 0) < 24000) return old;
  await LocalStorage.setItem(busyKey, now);
  try {
    const next = await refreshSources(p, environment.assetsPath, old, force);
    await LocalStorage.setItem(cacheKey, JSON.stringify(next));
    return next;
  } finally {
    await LocalStorage.removeItem(busyKey);
  }
}
function refresh(p: Options, force = false) {
  if (!reading)
    reading = poll(p, force).finally(() => {
      reading = undefined;
    });
  return reading;
}

export function useClocks() {
  const p = getPreferenceValues<Options>();
  const signature = JSON.stringify(p);
  const [now, setNow] = useState(Date.now);
  const [data, setData] = useState<State>({});
  const [ends, setEnds] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const t = Date.now();
      setNow(t);
      timer = setTimeout(tick, 1010 - (t % 1000));
    }
    async function check() {
      try {
        const update = await refresh(p);
        if (!closed) setData(update);
      } finally {
        if (!closed) setLoading(false);
      }
    }
    async function start() {
      const items = await LocalStorage.allItems();
      if (closed) return;
      setEnds(items[modeKey] === true);
      const previous = stateFrom(items[cacheKey] as string);
      if (Object.keys(previous).length) {
        setData(previous);
        setLoading(false);
      }
      await check();
    }
    tick();
    void start().catch(() => setLoading(false));
    const poller = setInterval(() => void check().catch(() => {}), 30000);
    return () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(poller);
    };
  }, [signature]);

  async function switchMode() {
    await LocalStorage.setItem(modeKey, !ends);
    setEnds(!ends);
  }
  async function manualRefresh() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Checking usage" });
    try {
      const next = await refresh(p, true);
      setData(next);
      const unavailable = Object.values(next).some((s) => s.issue);
      toast.style = unavailable ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = unavailable ? "Some readings unavailable" : "Usage updated";
      toast.message = unavailable ? "Check View Reset Times for the last readings." : "";
    } catch {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not check usage";
    }
  }
  return { p, data, zone: makeZone(p), now, loading, ends, switchMode, manualRefresh };
}
export type Clock = ReturnType<typeof useClocks>;
