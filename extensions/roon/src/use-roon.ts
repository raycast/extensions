import { useEffect, useState } from "react";
import { connectRoon, type Control, type Roon } from "./roon";
import { open, showFailure, withRoon } from "./run";
import { loadLast, loadRecent, loadZone, saveLast, saveRecent, store, turn } from "./store";
import { emptyState, type LastSeen, pickZone, remaining } from "./view";

export const connect = () => open("connect");

export function useRoon({ polite = false } = {}) {
  const [preferred, setPreferred] = useState<string>();
  const [recent, setRecent] = useState<string>();
  const [roon, setRoon] = useState<Roon>();
  const [last, setLast] = useState<LastSeen>();
  // Another command is using the connection, so Roon is reachable and what that command saved is current.
  const [isElsewhere, setIsElsewhere] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let disconnect: (() => void) | undefined;
    let unmounted = false;
    let seen: LastSeen | undefined;
    // Goes up with every change, so that a saved state that arrives late does not replace a newer one.
    let changes = 0;
    const lost = (value: LastSeen | undefined) => {
      setLast(value);
      setIsElsewhere(false);
      setRoon(undefined);
      setIsLoading(false);
    };
    // Raycast fails a run that is still loading after 30 seconds.
    const timeout = setTimeout(async () => {
      const saved = await loadLast();
      if (!seen && !unmounted) lost(saved);
    }, 8000);
    const start = async () => {
      // Not useLocalStorage: the zone has to be known before the connection opens, or a control could go to another zone.
      const [name, recentName] = await Promise.all([loadZone(), loadRecent()]);
      if (unmounted) return () => undefined;
      setPreferred(name);
      setRecent(recentName);
      return connectRoon({ store, turn, polite, onChange, onElsewhere: polite ? onElsewhere : undefined });
    };
    const onElsewhere = async () => {
      const before = changes;
      const [saved, recentName] = await Promise.all([loadLast(), loadRecent()]);
      if (!saved || unmounted || changes !== before) return;
      setRecent(recentName);
      clearTimeout(timeout);
      seen = { ...saved, at: Date.now() };
      setLast(seen);
      setIsElsewhere(true);
      setRoon(undefined);
      setIsLoading(false);
    };
    const onChange = (next: Roon | undefined) => {
      clearTimeout(timeout);
      changes++;
      if (!next) {
        seen = seen && { ...seen, at: Date.now() };
        if (seen) saveLast(seen);
        return lost(seen);
      }
      seen = { zones: next.zones, at: Date.now() };
      saveLast(seen);
      setIsElsewhere(false);
      setRoon(next);
      setIsLoading(false);
    };
    start().then((stop) => (unmounted ? stop() : (disconnect = stop)));
    return () => {
      unmounted = true;
      clearTimeout(timeout);
      disconnect?.();
    };
  }, []);

  useEffect(() => {
    if (roon || isElsewhere || !last) return;
    const timer = setTimeout(() => setLast(undefined), remaining(last, Date.now()));
    return () => clearTimeout(timer);
  }, [roon, isElsewhere, last]);

  const zones = roon?.zones ?? (remaining(last, Date.now()) ? last?.zones : undefined);
  const zone = zones && pickZone(zones, preferred, recent);
  const current = roon && zone?.display_name;
  useEffect(() => {
    if (!current) return;
    setRecent(current);
    saveRecent(current);
  }, [current]);
  const send = (command: Control) => () =>
    (roon ? roon.control(zone!, command) : withRoon((next) => next.control(zone!, command))).catch(showFailure);

  return {
    roon,
    preferred,
    recent,
    setPreferred,
    isConnected: !!roon || isElsewhere,
    zone,
    isLoading,
    send,
    empty: emptyState(roon?.zones ?? (isElsewhere ? last?.zones : undefined), preferred),
  };
}
