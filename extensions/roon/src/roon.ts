import { randomUUID } from "node:crypto";
import RoonApi, { type Connection } from "node-roon-api";
import RoonApiBrowse from "node-roon-api-browse";
import RoonApiTransport from "node-roon-api-transport";
import type { BrowseApi } from "./browse";
import { applyQueue, isPlaying, type Output, QUEUE_LIMIT, type QueueItem, type Settings, type Zone } from "./view";

export type Control = "playpause" | "previous" | "next" | "play" | "pause" | "stop";
export type Roon = BrowseApi & {
  zones: Zone[];
  control: (zone: Zone, command: Control) => Promise<void>;
  seekBy: (zone: Zone, seconds: number) => Promise<void>;
  changeSettings: (zone: Zone, settings: Partial<Settings>) => Promise<void>;
  setVolume: (output: Output, value: number) => Promise<void>;
  stepVolume: (output: Output, steps: 1 | -1) => Promise<void>;
  mute: (output: Output, muted: boolean) => Promise<void>;
  transfer: (from: Zone, to: Zone) => Promise<void>;
  playFromHere: (zone: Zone, item: QueueItem) => Promise<void>;
  watchQueue: (zoneId: string, onChange: (queue: QueueItem[]) => void) => () => void;
  imageUrl: (key: string, size?: number) => string;
};
export type Address = { host: string; port: number };
// The library's own state (tokens), plus the server address that worked last, and what tells this Mac from others.
type State = { address?: Address; tokens?: object; install?: string };
export type Store = { load: () => Promise<State>; save: (state: State) => void };

// Roon leaves some requests unanswered, and a connection that died silently answers none.
const ANSWER_LIMIT = 5000;
// Searches include the streaming services, which can take several seconds.
const BROWSE_LIMIT = 20_000;

function answer<T>(limit: number, send: (callback: (error: string | false, body?: T) => void) => void) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Roon did not answer. Check Roon, then try again.")), limit);
    send((error, body) => {
      clearTimeout(timer);
      if (error) reject(new Error(error));
      else resolve(body as T);
    });
  });
}
const done = (send: (callback: (error: string | false) => void) => void) => answer<void>(ANSWER_LIMIT, send);

type Api = Omit<Roon, "zones">;

export const imageUrl = ({ host, port }: Address, key: string, size = 128) =>
  `http://${host}:${port}/api/image/${encodeURIComponent(key)}?scale=fit&width=${size}&height=${size}&format=image/jpeg`;

// Calls back after every change of a zone, also of its position alone.
type WatchZone = (zoneId: string, onChange: (zone: Zone) => void) => () => void;

// Roon queues a classical work as one item. How much of the queue is left tells whether a later movement of it plays. Roon
// counts in whole seconds throughout, so this is exact, also for a short first movement and in a long queue.
function isInLaterMovement({ now_playing: playing, queue_time_remaining: left }: Zone, queue: QueueItem[]) {
  const { length = 0 } = queue[0];
  if (!playing?.length || left == null || length <= playing.length) return false;
  const total = queue.reduce((sum, item) => sum + (item.length ?? 0), 0);
  return total - left - (playing.seek_position ?? 0) > 0;
}

function createApi(
  transport: RoonApiTransport,
  browser: RoonApiBrowse,
  zones: Map<string, Zone>,
  watchZone: WatchZone,
): Omit<Api, "imageUrl"> {
  const watchQueue = (zoneId: string, onChange: (queue: QueueItem[]) => void, limit = QUEUE_LIMIT) => {
    let queue: QueueItem[] = [];
    let stopped = false;
    const subscription = transport.subscribe_queue(zoneId, limit, (response, data) => {
      if (stopped || (response !== "Subscribed" && response !== "Changed")) return;
      queue = applyQueue(queue, data);
      onChange(queue);
    });
    return () => {
      stopped = true;
      subscription.unsubscribe();
    };
  };
  return {
    control: (zone, command) => done((cb) => transport.control(zone.zone_id, command, cb)),
    seekBy: (zone, seconds) => done((cb) => transport.seek(zone.zone_id, "relative", seconds, cb)),
    changeSettings: (zone, settings) => done((cb) => transport.change_settings(zone.zone_id, settings, cb)),
    setVolume: (output, value) => done((cb) => transport.change_volume(output, "absolute", value, cb)),
    // An output with only plus and minus has no step size.
    stepVolume: (output, steps) => {
      const how = output.volume?.type === "incremental" ? "relative" : "relative_step";
      return done((cb) => transport.change_volume(output, how, steps, cb));
    },
    mute: (output, muted) => done((cb) => transport.mute(output, muted ? "mute" : "unmute", cb)),
    transfer: (from, to) => done((cb) => transport.transfer_zone(from.zone_id, to.zone_id, cb)),
    // Roon does not answer play_from_here, not even when it cannot play the item, so what happens has to confirm it. The
    // queue then starts with the item. If it did so before, that says nothing, so the item is started again with two
    // requests that Roon does answer. They stay in one movement, so a later one takes play_from_here as well.
    playFromHere: async (zone, { queue_item_id: itemId }) => {
      const { zone_id: zoneId } = zone;
      const current = () => zones.get(zoneId) ?? zone;
      const stops: (() => void)[] = [];
      const play = answer<{ isFirst: boolean }>(ANSWER_LIMIT, (cb) => {
        let queue: QueueItem[] | undefined;
        let wasFirst = false;
        const look = () => {
          if (queue?.[0]?.queue_item_id !== itemId) return;
          const isAtStart = isPlaying(current()) && !isInLaterMovement(current(), queue);
          if (!wasFirst || isAtStart) cb(false, { isFirst: false });
        };
        const onQueue = (next: QueueItem[]) => {
          const isSent = !!queue;
          queue = next;
          if (isSent) return look();
          const index = queue.findIndex(({ queue_item_id: id }) => id === itemId);
          if (index < 0) return cb("This track is no longer in the queue");
          wasFirst = index === 0;
          if (wasFirst && !isInLaterMovement(current(), queue)) return cb(false, { isFirst: true });
          transport.play_from_here(zoneId, itemId, (message) =>
            cb(message?.name === "Success" ? false : (message?.name ?? "NetworkError"), { isFirst: false }),
          );
        };
        // All of it, because the time that is left counts all of it.
        const limit = Math.max(QUEUE_LIMIT, zone.queue_items_remaining ?? 0);
        stops.push(watchQueue(zoneId, onQueue, limit), watchZone(zoneId, look));
      });
      const { isFirst } = await play.finally(() => stops.forEach((stop) => stop()));
      if (!isFirst) return;
      // Live radio has no length and no beginning.
      if (current().now_playing?.length) await done((cb) => transport.seek(zoneId, "absolute", 0, cb));
      await done((cb) => transport.control(zoneId, "play", cb));
    },
    watchQueue,
    browse: (options) => answer(BROWSE_LIMIT, (cb) => browser.browse(options, cb)),
    load: (options) => answer(BROWSE_LIMIT, (cb) => browser.load(options, cb)),
  };
}

// Roon keeps one connection per extension and drops the older one, while every Raycast command connects by itself.
// The turn says which command may be connected, so that they do not keep dropping each other.
export type Holder = { id: string; isPolite: boolean; isConnected: boolean; isBrief?: boolean };
export type Turn = { holder: () => Holder | undefined; hold: (holder: Holder) => void; release: (id: string) => void };
export const TURN_TTL = 3000;
const TICK = 500;
// Connecting again takes less than this, even when the first attempt fails, so a shorter loss is not reported.
const GRACE = 4000;
// How long a connection attempt may take before it starts over. Grows, in case the server is just slow.
const PATIENCE = { first: 4000, step: 2000, most: 10_000 };
// The part of it that is for discovery, once the last known address has not answered.
const DISCOVERY = 2500;
// How long after a zone was added its state is asked for.
const RECHECK = 2000;
// How long Roon may take to register the extension, which includes waiting for the user to enable it.
const APPROVAL = 30_000;

type Options = {
  store: Store;
  turn: Turn;
  // Waits for its turn instead of taking it. For the widget and background refreshes.
  polite?: boolean;
  // Ends by itself once it has its answers, so an open view gives way to it.
  brief?: boolean;
  onChange: (roon: Roon | undefined) => void;
  // Called again and again while this command waits and the one whose turn it is has a connection.
  onElsewhere?: () => void;
};

export async function connectRoon(options: Options): Promise<() => void> {
  const { store, turn, polite: isPolite = false, brief: isBrief = false, onChange, onElsewhere } = options;
  const id: string = randomUUID();
  let isConnected = false;
  let wasConnected = false;
  let patience = PATIENCE.first;
  let closed = false;
  let closeSession: (() => void) | undefined;
  let api: Omit<Api, "imageUrl"> | undefined;
  let lost: NodeJS.Timeout | undefined;
  // Requests without a connection, each with what sends it and with the time that is left for it.
  const waiting = new Map<() => void, NodeJS.Timeout>();
  const watchers = new Map<object, { start: () => void; stop?: () => void }>();

  const ready = async () => {
    if (!api) {
      await new Promise<void>((resolve, reject) => {
        const wake = () => {
          clearTimeout(timer);
          waiting.delete(wake);
          resolve();
        };
        const timer = setTimeout(() => {
          waiting.delete(wake);
          reject(new Error("Not connected to Roon"));
        }, 5000);
        waiting.set(wake, timer);
      });
    }
    return api!;
  };
  // Stays valid when the connection is replaced, so open lists keep working.
  const stable: Api = {
    control: async (...args) => (await ready()).control(...args),
    seekBy: async (...args) => (await ready()).seekBy(...args),
    changeSettings: async (...args) => (await ready()).changeSettings(...args),
    setVolume: async (...args) => (await ready()).setVolume(...args),
    stepVolume: async (...args) => (await ready()).stepVolume(...args),
    mute: async (...args) => (await ready()).mute(...args),
    transfer: async (...args) => (await ready()).transfer(...args),
    playFromHere: async (...args) => (await ready()).playFromHere(...args),
    browse: async (...args) => (await ready()).browse(...args),
    load: async (...args) => (await ready()).load(...args),
    watchQueue: (...args) => {
      const key = {};
      const watcher: { start: () => void; stop?: () => void } = {
        start: () => (watcher.stop = api?.watchQueue(...args)),
      };
      watchers.set(key, watcher);
      watcher.start();
      return () => {
        watchers.delete(key);
        if (api) watcher.stop?.();
      };
    },
    imageUrl: (...args) => imageUrl(address!, ...args),
  };
  let address: Address | undefined;

  const report = () => {
    lost = undefined;
    onChange(undefined);
  };
  // From here on requests wait for the next connection instead of going to the dead one.
  const drop = () => {
    if (api && !closed) lost ??= setTimeout(report, GRACE);
    api = undefined;
    isConnected = false;
  };
  const leave = () => {
    closeSession?.();
    closeSession = undefined;
    drop();
  };
  const hold = () => turn.hold({ id, isPolite, isConnected, isBrief });
  const release = () => turn.release(id);
  // What the user opened goes before a refresh in the background, also when both have been waiting.
  const isTaken = () => {
    const holder = turn.holder();
    return !!holder && holder.id !== id && (isPolite || !holder.isPolite);
  };

  const enter = async () => {
    hold();
    // The library reads its state synchronously, so it is loaded up front.
    const state = await store.load();
    if (closed || isTaken()) return;
    // Roon keeps one connection per extension, so two Macs with the same id would keep dropping each other. Saved before
    // it is used, since every new id is another entry to approve. An approval from an earlier version stays valid.
    if (!state.install && !state.tokens) store.save(Object.assign(state, { install: randomUUID() }));
    // Another command may have come and gone in the meantime, and taken the entry with it.
    hold();
    const session = openSession(state, store, patience, {
      isTaken,
      onPaired: (next, nextAddress) => {
        patience = PATIENCE.first;
        api = next;
        address = nextAddress;
        for (const wake of [...waiting.keys()]) wake();
        for (const watcher of watchers.values()) watcher.start();
      },
      onZones: (zones) => {
        clearTimeout(lost);
        lost = undefined;
        onChange({ ...stable, zones });
        if (isConnected) return;
        isConnected = wasConnected = true;
        if (!isTaken()) hold();
      },
      // The next tick connects again, if it is still this command's turn.
      onLost: () => {
        drop();
        // Deferred, because the library is still going through its open requests at this point.
        setImmediate(() => closeSession === session && leave());
      },
    });
    closeSession = session;
    patience = Math.min(patience + PATIENCE.step, PATIENCE.most);
  };

  let entering = false;
  const tick = async (force = false) => {
    if (closed || entering) return;
    const holder = turn.holder();
    // What gave way before it was connected goes next, because an open view keeps the turn until it is closed. So does a
    // search that a view has interrupted.
    const isNext = !wasConnected || (isBrief && waiting.size > 0 && !holder?.isBrief);
    if (!isPolite && isNext && !closeSession && holder?.isConnected) force = true;
    if (isTaken() && !force) {
      leave();
      // The other one is done soon, and until then nothing is wrong.
      if (holder?.isBrief) for (const timer of waiting.values()) timer.refresh();
      // Another command of the user is still connecting, which says nothing about Roon yet.
      if (!turn.holder()?.isConnected) return void (isPolite || lost?.refresh());
      // Roon is reachable, so the loss only counts from when this command may connect again.
      lost ??= setTimeout(report, GRACE);
      lost.refresh();
      return onElsewhere?.();
    }
    if (closeSession) return hold();
    entering = true;
    await enter().finally(() => (entering = false));
  };
  const timer = setInterval(() => tick().catch(() => undefined), TICK);
  // Raycast ends commands without unmounting them, and the others would wait for the entry to expire.
  process.once("exit", release);
  const stop = () => {
    closed = true;
    clearInterval(timer);
    clearTimeout(lost);
    leave();
    process.off("exit", release);
    release();
  };
  try {
    await tick(!isPolite);
  } catch (error) {
    // Whoever has called this gets nothing to stop it with.
    stop();
    throw error;
  }
  return stop;
}

type SessionEvents = {
  isTaken: () => boolean;
  onPaired: (api: Omit<Api, "imageUrl">, address: Address) => void;
  onZones: (zones: Zone[]) => void;
  onLost: () => void;
};

function openSession(state: State, store: Store, patience: number, events: SessionEvents): () => void {
  const { isTaken, onPaired, onZones, onLost } = events;
  let closed = false;
  let isRegistering = false;
  const zones = new Map<string, Zone>();
  const zoneWatchers = new Set<() => void>();
  const watchZone: WatchZone = (zoneId, onChange) => {
    const look = () => {
      const zone = zones.get(zoneId);
      if (zone) onChange(zone);
    };
    zoneWatchers.add(look);
    return () => zoneWatchers.delete(look);
  };
  let recheck: NodeJS.Timeout | undefined;

  const roon = new RoonApi({
    extension_id: ["com.github.parsifal295.raycast-roon", state.install].filter(Boolean).join("."),
    display_name: "Raycast",
    display_version: "1.0.0",
    publisher: "parsifal295",
    email: "noreply@example.com",
    log_level: "none",
    get_persisted_state: () => {
      // The library first asks for this right before it registers, and registering drops the other connection.
      if (!isRegistering) {
        isRegistering = true;
        clearTimeout(fallback);
        clearTimeout(giveUp);
        // The first approval is left alone, because the entry in Roon's settings would come and go.
        if (state.address) startOverIn(APPROVAL);
        if (isTaken()) {
          direct?.transport.close();
          roon.disconnect_all();
          onLost();
        }
      }
      return state;
    },
    set_persisted_state: (next: State) => {
      state = next;
      store.save(next);
    },
    core_paired: (core) => {
      clearTimeout(giveUp);
      const { host, port } = core.moo.transport;
      if (state.address?.host !== host || state.address?.port !== port) {
        state = { ...state, address: { host, port } };
        store.save(state);
      }
      // Keyed by the class name, which the bundler may change, so the names are not written out here.
      if (closed) return;
      const transport = core.services[RoonApiTransport.name] as RoonApiTransport;
      const browser = core.services[RoonApiBrowse.name] as RoonApiBrowse;
      onPaired(createApi(transport, browser, zones, watchZone), { host, port });
      const update = (error: string | false, data?: { zones: Zone[] }) => {
        if (closed || error) return;
        // Changed in place, because the library keeps the position current on the objects it has sent.
        for (const zone of data?.zones ?? []) {
          const known = zones.get(zone.zone_id);
          if (known) Object.assign(known, zone);
        }
        onZones([...zones.values()]);
      };
      transport.subscribe_zones((response, data) => {
        if (closed || (response !== "Subscribed" && response !== "Changed")) return;
        if (response === "Subscribed") zones.clear();
        for (const id of data.zones_removed ?? []) zones.delete(id);
        for (const zone of [...(data.zones ?? []), ...(data.zones_added ?? []), ...(data.zones_changed ?? [])]) {
          zones.set(zone.zone_id, zone);
        }
        for (const look of zoneWatchers) look();
        // Roon reports a zone that has just been made by grouping as stopped, also while it plays, and does not correct it.
        if (data.zones_added) {
          clearTimeout(recheck);
          recheck = setTimeout(() => transport.get_zones(update), RECHECK);
        }
        // Seek-only updates arrive every second and change nothing that is shown.
        if (response === "Changed" && !data.zones_removed && !data.zones_added && !data.zones_changed) return;
        onZones([...zones.values()]);
      });
    },
    core_unpaired: () => {
      if (!closed) onLost();
    },
  });
  roon.init_services({ required_services: [RoonApiTransport, RoonApiBrowse] });

  // Discovery relies on a UDP packet that can get lost, with a retry only after 10 seconds and later once a minute,
  // so the last address is tried first, and again when nothing has come of it.
  let direct: Connection | undefined;
  let fallback: NodeJS.Timeout | undefined;
  let giveUp: NodeJS.Timeout | undefined;
  const startOverIn = (limit: number) => {
    clearTimeout(giveUp);
    giveUp = setTimeout(() => !closed && onLost(), limit);
  };
  const discover = () => {
    if (closed || !direct) return;
    clearTimeout(fallback);
    // The server was there a moment ago, or another command took over and reconnecting would only drop that one.
    if (isRegistering || isTaken()) return onLost();
    const { transport } = direct;
    direct = undefined;
    transport.close();
    roon.start_discovery();
    // An address that refuses at once may work again in a moment, for example while the Mac wakes up.
    startOverIn(Math.max(DISCOVERY, patience - PATIENCE.first));
  };
  if (state.address) {
    direct = roon.ws_connect({ ...state.address, onclose: discover, onerror: discover });
    // Leaves discovery the same time in every attempt.
    fallback = setTimeout(discover, patience - DISCOVERY);
    startOverIn(patience);
  } else {
    roon.start_discovery();
    startOverIn(PATIENCE.most);
  }

  return () => {
    closed = true;
    clearTimeout(fallback);
    clearTimeout(giveUp);
    clearTimeout(recheck);
    direct?.transport.close();
    roon.stop_discovery();
    roon.disconnect_all();
  };
}
