import { isDeepStrictEqual } from "node:util";
import { useEffect, useState } from "react";
import { connectRoon, type Control, type Roon } from "./roon";
import { open, showFailure, withRoon } from "./run";
import { loadLast, loadRecent, loadZone, saveLast, saveRecent, saveZone, store, turn } from "./store";
import {
  emptyState,
  findZone,
  followRecent,
  isHeld,
  isPlaying,
  type LastSeen,
  pickZone,
  type RecentZone,
  recentZone,
  remaining,
  savedZone,
  type SavedZone,
  type Zone,
} from "./view";

export const connect = () => open("connect");

// While another command has the connection, what it saves is read twice a second, and most of the time nothing is new.
// Raycast warns about a command that draws again and again without a change, so the same value stays.
const unlessSame =
  <T>(next: T) =>
  (before: T) =>
    isDeepStrictEqual(before, next) ? before : next;

type Options = {
  polite?: boolean;
  // Stays with this zone, whichever is the current one.
  only?: SavedZone;
};

export function useRoon({ polite = false, only }: Options = {}) {
  const [chosen, setChosen] = useState<SavedZone>();
  const [recent, setRecent] = useState<RecentZone>();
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
      const saved = await loadLast().catch(() => undefined);
      if (!seen && !unmounted) lost(saved);
    }, 8000);
    // Not useLocalStorage: the zone has to be known before the connection opens, or a control could go to another zone.
    // It is read for every connection, because the command that had the one before may have changed it.
    const readZones = async () => {
      const [zone, used] = await Promise.all([loadZone(), loadRecent()]);
      if (unmounted) return;
      setChosen(unlessSame(zone));
      setRecent(unlessSame(used));
    };
    const load = async () => {
      await readZones();
      return store.load();
    };
    const start = async () => {
      // Also here, because a command that waits for its turn shows the last known zones.
      await readZones();
      if (unmounted) return () => undefined;
      const onOther = polite ? onElsewhere : undefined;
      return connectRoon({ store: { ...store, load }, turn, polite, onChange, onElsewhere: onOther });
    };
    const onElsewhere = async () => {
      const before = changes;
      await readZones();
      const saved = await loadLast();
      if (!saved || unmounted || changes !== before) return;
      clearTimeout(timeout);
      seen = { ...saved, at: Date.now() };
      setLast(unlessSame<LastSeen | undefined>(saved));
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
    const failed = (error: unknown) => {
      if (unmounted) return;
      clearTimeout(timeout);
      lost(undefined);
      // The widget and the menu bar player start again and again in the background, where a message would only disturb.
      if (!polite) showFailure(error);
    };
    start().then((stop) => (unmounted ? stop() : (disconnect = stop)), failed);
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

  const zones = roon?.zones ?? (isElsewhere || remaining(last, Date.now()) ? last?.zones : undefined);
  const zone = zones && (only ? findZone(zones, only) : pickZone(zones, chosen, recent));
  const keepRecent = (used: RecentZone) => {
    setRecent(used);
    return saveRecent(used);
  };
  // Makes this the zone used last.
  const remember = (used: Zone) => keepRecent(recentZone(used, zones!));
  const choose = async (next: Zone | undefined) => {
    const saved = next && savedZone(next);
    await saveZone(saved);
    setChosen(saved);
    // Whoever goes back to Automatic wants the zone that plays, also when it played before.
    if (!next && recent) await keepRecent({ ...recent, playing: [] });
  };
  // Only music that plays counts as use, or a zone shown for want of a better one would replace the one used last. What
  // the widget and the background refreshes show does not count either while that zone is held.
  const playing = roon && isPlaying(zone) && !(polite && isHeld(recent)) ? zone : undefined;
  useEffect(() => {
    if (!roon) return;
    const next = recent && followRecent(recent, roon.zones);
    if (playing && findZone(roon.zones, recent) !== playing) remember(playing);
    else if (next && next !== recent) keepRecent(next);
    // Earlier versions saved the name alone, which grouping changes.
    if (chosen && !chosen.output && zone && !only) choose(zone);
  }, [roon, recent, chosen]);
  // Takes the connection for one request while another command has it.
  const request = <T>(task: (roon: Roon) => Promise<T>) => (roon ? task(roon) : withRoon(task));
  const control = async (command: Control) => {
    const target = zone!;
    // Before the music stops, or the view would move on to another zone that plays.
    await remember(target);
    await request((next) => next.control(target, command));
  };

  return {
    roon,
    chosen,
    choose,
    remember,
    isConnected: !!roon || isElsewhere,
    zones,
    zone,
    isLoading,
    request,
    control,
    empty: emptyState(roon?.zones ?? (isElsewhere ? last?.zones : undefined), zone, only ?? chosen),
  };
}
